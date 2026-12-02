import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from './authContext';
import { useLang } from './i18n';
import { configured } from './firebase';
import {
  buildPairedRows,
  computeResearchAnalytics,
  RESEARCH_MAX_SCORE,
} from './researchStudyAdminScoring';
import {
  ACTIVE_STUDY_ID,
  AGE_GROUP_OPTIONS,
  DEFAULT_STUDY_CONFIG,
  EDUCATION_LEVEL_OPTIONS,
  GENDER_OPTIONS,
  getGovernorateLabel,
  getOptionLabel,
  PREVIOUS_ANTIBIOTIC_USE_OPTIONS,
  RESEARCH_STUDY_META,
} from './researchStudyData';
import {
  fetchResearchStudyDataset,
  fetchStudyConfig,
  isTrustedResearchBackendConfigured,
  requestAuthorizedResearchExport,
  saveStudyConfig,
} from './researchStudyService';
import {
  DemographicGroupSummary,
  EthicsApprovalStatus,
  ResearchExportFormat,
  ResearchExportScope,
  ResearchExportSummary,
  ResearchLang,
  ResearchParticipantRecord,
  ResearchResponseRecord,
  ResearchStudyConfig,
  StudyStatus,
} from './researchStudyTypes';
import './researchStudy.css';

interface ResearchStudyDashboardProps {
  embeddedInAdmin?: boolean;
}

function fmtPct(v: number | null): string {
  return v === null ? '—' : `${v.toFixed(1)}%`;
}

function fmtDiffPct(v: number | null): string {
  if (v === null) return '—';
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(1)}%`;
}

function fmtScore(v: number | null): string {
  return v === null ? '—' : `${v.toFixed(2)} / ${RESEARCH_MAX_SCORE}`;
}

function DemographicTable({
  title,
  rows,
  lang,
}: {
  title: string;
  rows: DemographicGroupSummary[];
  lang: ResearchLang;
}) {
  const isAr = lang === 'ar';
  return (
    <div className="rs-card rs-stack" style={{ gap: '10px' }}>
      <h3 style={{ margin: 0 }}>{title}</h3>
      {rows.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>
          {isAr ? 'لا توجد بيانات مسجلة بعد.' : 'No recorded data yet.'}
        </p>
      ) : (
        <div className="rs-table-wrap">
          <table className="rs-table">
            <thead>
              <tr>
                <th>{isAr ? 'الفئة' : 'Category'}</th>
                <th>{isAr ? 'إجمالي المشاركين' : 'Total N'}</th>
                <th>{isAr ? 'الأزواج المكتملة' : 'Complete Pairs'}</th>
                <th>{isAr ? 'متوسط القبلي (%)' : 'Mean Pre (%)'}</th>
                <th>{isAr ? 'متوسط البعدي (%)' : 'Mean Post (%)'}</th>
                <th>{isAr ? 'متوسط التغير (%)' : 'Mean Change (%)'}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td>{r.label[lang]}</td>
                  <td>{r.totalParticipants}</td>
                  <td>{r.completePairs}</td>
                  <td>{fmtPct(r.meanPrePercentage)}</td>
                  <td>{fmtPct(r.meanPostPercentage)}</td>
                  <td style={{ fontWeight: 700 }}>{fmtDiffPct(r.meanChangePercentage)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/**
 * Authorized Researcher Dashboard (Phase 11).
 *
 * Accessible ONLY to authorized research administrators (`admin`, `owner`, or `researcher`).
 * - Strictly separates complete paired records from incomplete records.
 * - Never fabricates qualitative categories (Poor/Fair/Good/Excellent).
 * - Never makes statistical significance (p-value) claims without running formal paired tests.
 * - Exports strictly anonymous CSV and multi-sheet Excel workbooks (zero PII).
 */
export default function ResearchStudyDashboard({
  embeddedInAdmin = false,
}: ResearchStudyDashboardProps) {
  const { user, role, loading: authLoading } = useAuth();
  const { lang: siteLang } = useLang();
  const lang: ResearchLang = siteLang === 'ar' ? 'ar' : 'en';
  const isAr = lang === 'ar';

  const isAuthorized = Boolean(
    user && ['admin', 'owner', 'researcher'].includes(String(role || ''))
  );

  const [studyConfig, setStudyConfig] = useState<ResearchStudyConfig>(DEFAULT_STUDY_CONFIG);
  const [participants, setParticipants] = useState<ResearchParticipantRecord[]>([]);
  const [responses, setResponses] = useState<ResearchResponseRecord[]>([]);
  const [recordFilter, setRecordFilter] = useState<'all' | 'active_only' | 'test_only'>('all');
  const [loading, setLoading] = useState(true);
  const [savingCfg, setSavingCfg] = useState(false);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [exportScope, setExportScope] = useState<ResearchExportScope>('active_all_eligible');
  const [exportBusy, setExportBusy] = useState<ResearchExportFormat | null>(null);
  const [exportError, setExportError] = useState('');
  const [exportSuccessFile, setExportSuccessFile] = useState('');
  const [lastExportSummary, setLastExportSummary] = useState<ResearchExportSummary | null>(null);
  const isStrictAdmin = Boolean(user && ['admin', 'owner'].includes(String(role || '')));
  const exportBackendReady = isTrustedResearchBackendConfigured();

  const handleServerExport = async (format: ResearchExportFormat) => {
    setExportBusy(format);
    setExportError('');
    setExportSuccessFile('');
    try {
      const res = await requestAuthorizedResearchExport({
        studyId: ACTIVE_STUDY_ID,
        format,
        scope: exportScope,
      });
      if (!res.success) {
        setExportError(
          res.message ||
            (isAr ? 'تعذر إنشاء ملف التصدير عبر الخادم الموثوق.' : 'Failed to generate export on trusted server.')
        );
        return;
      }
      if (res.summary) setLastExportSummary(res.summary);
      if (res.fileName) setExportSuccessFile(res.fileName);
    } finally {
      setExportBusy(null);
    }
  };

  const loadAll = async () => {
    setLoading(true);
    setErrMsg('');
    try {
      const [cfg, dataset] = await Promise.all([
        fetchStudyConfig(ACTIVE_STUDY_ID),
        fetchResearchStudyDataset(ACTIVE_STUDY_ID),
      ]);
      setStudyConfig(cfg);
      setParticipants(dataset.participants);
      setResponses(dataset.responses);
    } catch (err) {
      setErrMsg(
        err instanceof Error
          ? err.message
          : isAr
          ? 'تعذر تحميل بيانات الدراسة البحثية.'
          : 'Failed to load research study dataset.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authLoading && isAuthorized) {
      void loadAll();
    } else if (!authLoading) {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, isAuthorized]);

  const allPairedRows = useMemo(
    () => buildPairedRows(participants, responses),
    [participants, responses]
  );

  const filteredRows = useMemo(() => {
    if (recordFilter === 'active_only') return allPairedRows.filter((r) => !r.testModeRecord);
    if (recordFilter === 'test_only') return allPairedRows.filter((r) => r.testModeRecord);
    return allPairedRows;
  }, [allPairedRows, recordFilter]);

  const analytics = useMemo(() => computeResearchAnalytics(filteredRows), [filteredRows]);

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setMsg('');
    setErrMsg('');

    // Prevent switching to Active study mode without entering an official ethics approval reference
    if (
      studyConfig.status === 'active' &&
      (studyConfig.ethicsApprovalStatus !== 'approved' || !studyConfig.ethicsApprovalRef.trim())
    ) {
      setErrMsg(
        isAr
          ? 'لا يمكن تفعيل الوضع النشط للدراسة قبل تحديد حالة «معتمدة أخلاقيًا» وإدخال رقم/مرجع الموافقة الأخلاقية الرسمي.'
          : 'Cannot activate live study collection until Ethics Approval Status is "Approved" and an official ethics approval reference is entered.'
      );
      return;
    }

    setSavingCfg(true);
    try {
      await saveStudyConfig(studyConfig, user.uid);
      setMsg(
        isAr
          ? 'تم حفظ إعدادات الدراسة البحثية بنجاح.'
          : 'Research study configuration saved successfully.'
      );
    } catch (err) {
      setErrMsg(
        err instanceof Error
          ? err.message
          : isAr
          ? 'تعذر حفظ إعدادات الدراسة.'
          : 'Failed to save study configuration.'
      );
    } finally {
      setSavingCfg(false);
    }
  };

  const wrapperClass = embeddedInAdmin ? 'rs-stack' : 'rs-page rs-page-wide rs-stack';

  if (authLoading) {
    return (
      <div className={wrapperClass} dir={isAr ? 'rtl' : 'ltr'}>
        <div className="rs-card center">
          <p style={{ margin: 0 }}>{isAr ? 'جارٍ التحقق من الصلاحيات...' : 'Checking authorization...'}</p>
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <main className="rs-page" dir={isAr ? 'rtl' : 'ltr'}>
        <div className="rs-card rs-stack">
          <h1 style={{ margin: 0 }}>
            {isAr ? 'لوحة الباحث — وصول مقيد' : 'Researcher Dashboard — Restricted Access'}
          </h1>
          <p className="alert" style={{ margin: 0 }}>
            {isAr
              ? 'هذه اللوحة مخصصة فقط لمسؤولي البحث المعتمدين (Admin / Owner / Researcher). يرجى تسجيل الدخول بحساب بحثي مصرح له عبر لوحة الإدارة.'
              : 'This dashboard is restricted to authorized research administrators (Admin / Owner / Researcher). Please sign in with an authorized account.'}
          </p>
          <div className="row wrapRow">
            <Link to="/admin" className="btn">
              {isAr ? 'الذهاب إلى تسجيل دخول الإدارة' : 'Go to Admin Sign-In'}
            </Link>
            <Link to="/research-study" className="btn ghost">
              {isAr ? 'صفحة المشاركة في الدراسة' : 'Participant Study Page'}
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const targetProgressPct = Math.min(
    100,
    Math.round((analytics.completePairedRecords / Math.max(1, studyConfig.provisionalTargetSample)) * 100)
  );

  const maxBucketCount = Math.max(
    1,
    ...analytics.scoreDistribution.map((b) => Math.max(b.preCount, b.postCount))
  );

  return (
    <div className={wrapperClass} dir={isAr ? 'rtl' : 'ltr'} lang={lang}>
      {/* Header */}
      <section className="rs-hero-banner" style={{ marginBottom: 0 }}>
        <div className="rs-hero-top">
          <span className="rs-institution-pill">
            🔬 {RESEARCH_STUDY_META.institution[lang]} • {RESEARCH_STUDY_META.supervisor[lang]}
          </span>

        </div>
        <h2 className="rs-hero-title">
          {isAr ? 'لوحة تحكم الباحث — الدراسة البحثية المستقلة' : 'Researcher Dashboard — Independent Research Study'}
        </h2>
        <p className="rs-hero-sub">{RESEARCH_STUDY_META.title[lang]}</p>
      </section>

      {!configured && (
        <div className="alert">
          {isAr
            ? 'إعدادات Firebase غير مفعلة حاليًا؛ لن تظهر بيانات سحابية حتى يتم ربط المشروع بـ Firestore.'
            : 'Firebase is not configured in this environment; cloud study records will load once Firestore credentials are set.'}
        </div>
      )}

      {/* Study Governance & Ethics Control Panel */}
      <form className="rs-card rs-stack" onSubmit={handleSaveConfig}>
        <div className="rs-actions-row">
          <h3 style={{ margin: 0 }}>
            {isAr ? 'إعدادات الحوكمة والموافقة الأخلاقية' : 'Study Governance & Ethics Settings'}
          </h3>
          <span
            className={`badge ${
              studyConfig.status === 'active'
                ? 'approved'
                : studyConfig.status === 'test_mode'
                ? 'pending_review'
                : 'archived'
            }`}
          >
            {studyConfig.status === 'test_mode'
              ? isAr
                ? 'وضع الاختبار (Test Mode)'
                : 'Test Mode'
              : studyConfig.status === 'active'
              ? isAr
                ? 'نشط لجمع البيانات'
                : 'Active Collection'
              : studyConfig.status === 'paused'
              ? isAr
                ? 'متوقف مؤقتًا'
                : 'Paused'
              : isAr
              ? 'مغلق'
              : 'Closed'}
          </span>
        </div>

        <div className="rs-info-grid">
          <div className="rs-stack" style={{ gap: '4px' }}>
            <label htmlFor="rs-cfg-status" className="small" style={{ fontWeight: 700 }}>
              {isAr ? 'حالة الدراسة' : 'Study Status'}
            </label>
            <select
              id="rs-cfg-status"
              value={studyConfig.status}
              onChange={(e) =>
                setStudyConfig((prev) => ({ ...prev, status: e.target.value as StudyStatus }))
              }
            >
              <option value="test_mode">{isAr ? 'وضع الاختبار (Test Mode)' : 'Test Mode (Pre-Ethics)'}</option>
              <option value="active">{isAr ? 'نشط (بعد الموافقة الأخلاقية)' : 'Active (Post-Ethics Approval)'}</option>
              <option value="paused">{isAr ? 'متوقف مؤقتًا' : 'Paused'}</option>
              <option value="closed">{isAr ? 'مغلق' : 'Closed'}</option>
            </select>
          </div>

          <div className="rs-stack" style={{ gap: '4px' }}>
            <label htmlFor="rs-cfg-ethics-status" className="small" style={{ fontWeight: 700 }}>
              {isAr ? 'حالة الموافقة الأخلاقية' : 'Ethics Approval Status'}
            </label>
            <select
              id="rs-cfg-ethics-status"
              value={studyConfig.ethicsApprovalStatus}
              onChange={(e) =>
                setStudyConfig((prev) => ({
                  ...prev,
                  ethicsApprovalStatus: e.target.value as EthicsApprovalStatus,
                }))
              }
            >
              <option value="pending_approval">
                {isAr ? 'قيد الانتظار (لم تصدر بعد)' : 'Pending Institutional Approval'}
              </option>
              <option value="approved">{isAr ? 'معتمدة رسميًا' : 'Formally Approved'}</option>
            </select>
          </div>

          <div className="rs-stack" style={{ gap: '4px' }}>
            <label htmlFor="rs-cfg-ethics-ref" className="small" style={{ fontWeight: 700 }}>
              {isAr ? 'مرجع الموافقة الأخلاقية (يُترك فارغًا حتى الصدور)' : 'Ethics Approval Ref (blank until issued)'}
            </label>
            <input
              id="rs-cfg-ethics-ref"
              type="text"
              dir="ltr"
              value={studyConfig.ethicsApprovalRef}
              onChange={(e) =>
                setStudyConfig((prev) => ({ ...prev, ethicsApprovalRef: e.target.value }))
              }
              placeholder={isAr ? 'أدخل الرقم الرسمي بعد الموافقة فقط' : 'Enter official IRB/REC ref after approval'}
            />
          </div>

          <div className="rs-stack" style={{ gap: '4px' }}>
            <label htmlFor="rs-cfg-contact" className="small" style={{ fontWeight: 700 }}>
              {isAr ? 'وسيلة تواصل رسمية للفريق (اختياري)' : 'Official Research Contact (optional)'}
            </label>
            <input
              id="rs-cfg-contact"
              type="text"
              value={studyConfig.officialContactInfo}
              onChange={(e) =>
                setStudyConfig((prev) => ({ ...prev, officialContactInfo: e.target.value }))
              }
              placeholder={isAr ? 'البريد المؤسسي عند توفره' : 'Institutional email if supplied'}
            />
          </div>
        </div>

        <div className="rs-actions-row">
          <button type="submit" className="btn small" disabled={savingCfg || !configured}>
            {savingCfg
              ? isAr
                ? 'جارٍ الحفظ...'
                : 'Saving...'
              : isAr
              ? 'حفظ إعدادات الدراسة'
              : 'Save Study Settings'}
          </button>
          <button type="button" className="btn ghost small" onClick={() => void loadAll()} disabled={loading}>
            🔄 {isAr ? 'تحديث البيانات' : 'Refresh Data'}
          </button>
        </div>

        {msg && <p className="small" style={{ color: 'var(--ok, #0a7c5a)', fontWeight: 700, margin: 0 }}>{msg}</p>}
        {errMsg && <div className="alert" role="alert">{errMsg}</div>}
      </form>

      {/* Dashboard View Filter */}
      <section className="rs-card rs-actions-row">
        <div className="row wrapRow" style={{ gap: '8px' }}>
          <label htmlFor="rs-record-filter" className="small" style={{ fontWeight: 700 }}>
            {isAr ? 'تصفية عرض اللوحة:' : 'Dashboard View Filter:'}
          </label>
          <select
            id="rs-record-filter"
            value={recordFilter}
            onChange={(e) =>
              setRecordFilter(e.target.value as 'all' | 'active_only' | 'test_only')
            }
            style={{ width: 'auto' }}
          >
            <option value="all">{isAr ? 'جميع السجلات' : 'All Records'}</option>
            <option value="active_only">{isAr ? 'الدراسة النشطة فقط' : 'Active Study Only'}</option>
            <option value="test_only">{isAr ? 'سجلات وضع الاختبار فقط' : 'Test Mode Records Only'}</option>
          </select>
        </div>
      </section>

      {/* Researcher-Only Data Export & Quality Management Section */}
      <section className="rs-card rs-stack" aria-label={isAr ? 'تصدير البيانات البحثية' : 'Research Data Export'}>
        <div className="rs-actions-row">
          <div>
            <h3 style={{ margin: 0 }}>
              {isAr ? '📦 نظام تصدير وإدارة البيانات البحثية (للباحثين المصرح لهم فقط)' : '📦 Research Data Export & Management (Authorized Only)'}
            </h3>
            <p className="small muted" style={{ margin: '4px 0 0' }}>
              {isAr
                ? 'يُنشئ الخادم الموثوق ملفات Excel (.xlsx) من 5 أوراق وملفات CSV منفصلة بترميز UTF-8 دون أي بيانات شخصية تعريفية، مع استبعاد سجلات وضع الاختبار افتراضيًا من صادرات الدراسة النشطة.'
                : 'Generated securely on the trusted server as a 5-sheet Excel (.xlsx) workbook or separate UTF-8 CSV files with zero PII, excluding test-mode records from active exports by default.'}
            </p>
          </div>
        </div>

        {!exportBackendReady && (
          <div className="alert" role="alert">
            {isAr
              ? 'الخادم البحثي الموثوق غير مفعّل حاليًا؛ يتطلب التصدير الموثق تفعيل Cloud Functions.'
              : 'Trusted research backend is not configured; authorized server-side exports require deployed Cloud Functions.'}
          </div>
        )}

        <div className="rs-stack" style={{ gap: '6px' }}>
          <label htmlFor="rs-export-scope" className="small" style={{ fontWeight: 700 }}>
            {isAr ? 'نطاق البيانات المصدّرة:' : 'Export Dataset Scope:'}
          </label>
          <select
            id="rs-export-scope"
            value={exportScope}
            onChange={(e) => setExportScope(e.target.value as ResearchExportScope)}
          >
            <option value="active_all_eligible">
              {isAr
                ? 'جميع السجلات المؤهلة للدراسة النشطة (يستبعد وضع الاختبار افتراضيًا)'
                : 'All Eligible Active-Study Records (excludes test_mode by default)'}
            </option>
            <option value="active_paired_only">
              {isAr
                ? 'السجلات المزدوجة المكتملة فقط — الدراسة النشطة (قبلي + بعدي)'
                : 'Completed Paired Active-Study Records Only (valid linked Pre + Post)'}
            </option>
            {isStrictAdmin && (
              <option value="test_data_only">
                {isAr
                  ? 'بيانات وضع الاختبار التجريبي فقط (للمسؤولين فقط)'
                  : 'Test-Mode Data Only (Authorized Administrators Only)'}
              </option>
            )}
          </select>
        </div>

        {/* Primary Export: Excel (.xlsx) 5-sheet workbook */}
        <div className="row wrapRow" style={{ gap: '8px' }}>
          <button
            type="button"
            className="btn"
            disabled={!exportBackendReady || exportBusy !== null}
            onClick={() => void handleServerExport('xlsx')}
          >
            {exportBusy === 'xlsx'
              ? isAr
                ? 'جارٍ إنشاء ملف Excel...'
                : 'Generating Excel (.xlsx)...'
              : isAr
              ? '📊 تصدير ملف Excel الكامل (.xlsx — 5 أوراق)'
              : '📊 Export Excel Workbook (.xlsx — 5 Sheets)'}
          </button>
        </div>

        {/* Secondary Exports: 4 Separate CSV Files */}
        <div className="rs-stack" style={{ gap: '6px' }}>
          <span className="small muted" style={{ fontWeight: 700 }}>
            {isAr ? 'ملفات CSV منفصلة (UTF-8):' : 'Separate CSV Downloads (UTF-8):'}
          </span>
          <div className="row wrapRow" style={{ gap: '8px' }}>
            <button
              type="button"
              className="btn ghost small"
              disabled={!exportBackendReady || exportBusy !== null}
              onClick={() => void handleServerExport('csv_participants')}
            >
              {exportBusy === 'csv_participants' ? '...' : isAr ? '📥 المشاركون (CSV)' : '📥 Participants (CSV)'}
            </button>
            <button
              type="button"
              className="btn ghost small"
              disabled={!exportBackendReady || exportBusy !== null}
              onClick={() => void handleServerExport('csv_pre_test')}
            >
              {exportBusy === 'csv_pre_test' ? '...' : isAr ? '📥 الاختبار القبلي (CSV)' : '📥 Pre-test (CSV)'}
            </button>
            <button
              type="button"
              className="btn ghost small"
              disabled={!exportBackendReady || exportBusy !== null}
              onClick={() => void handleServerExport('csv_post_test')}
            >
              {exportBusy === 'csv_post_test' ? '...' : isAr ? '📥 الاختبار البعدي (CSV)' : '📥 Post-test (CSV)'}
            </button>
            <button
              type="button"
              className="btn ghost small"
              disabled={!exportBackendReady || exportBusy !== null}
              onClick={() => void handleServerExport('csv_paired_results')}
            >
              {exportBusy === 'csv_paired_results' ? '...' : isAr ? '📥 النتائج المزدوجة (CSV)' : '📥 Paired Results (CSV)'}
            </button>
          </div>
        </div>

        {exportError && (
          <div className="alert" role="alert">
            {exportError}
          </div>
        )}

        {exportSuccessFile && (
          <div className="notice compact" role="status" style={{ margin: 0 }}>
            {isAr ? `✓ تم تنزيل ملف التصدير: ${exportSuccessFile}` : `✓ Downloaded export file: ${exportSuccessFile}`}
          </div>
        )}

        {/* Export Data Quality Summary & Date of Generation */}
        {lastExportSummary && (
          <div className="rs-info-box rs-stack" style={{ gap: '8px' }}>
            <div className="rs-actions-row">
              <strong>
                {isAr ? 'ملخص جودة البيانات المصدّرة' : 'Export Data Quality Summary'}
              </strong>
              <span className="small muted" dir="ltr">
                {isAr ? 'تاريخ الإنشاء:' : 'Generated:'} {lastExportSummary.generatedAt}
              </span>
            </div>
            <div className="rs-kpi-grid">
              <div className="rs-kpi-card">
                <span className="rs-kpi-label">{isAr ? 'إجمالي المسجلين (النطاق)' : 'Total Enrolled (Scope)'}</span>
                <span className="rs-kpi-value">{lastExportSummary.totalEnrolledParticipants}</span>
              </div>
              <div className="rs-kpi-card">
                <span className="rs-kpi-label">{isAr ? 'اختبارات قبلية مكتملة' : 'Completed Pre-tests'}</span>
                <span className="rs-kpi-value">{lastExportSummary.completedPreTests}</span>
              </div>
              <div className="rs-kpi-card">
                <span className="rs-kpi-label">{isAr ? 'اختبارات بعدية مكتملة' : 'Completed Post-tests'}</span>
                <span className="rs-kpi-value">{lastExportSummary.completedPostTests}</span>
              </div>
              <div className="rs-kpi-card">
                <span className="rs-kpi-label">{isAr ? 'أزواج صالحة مكتملة' : 'Valid Paired Records'}</span>
                <span className="rs-kpi-value">{lastExportSummary.validPairedRecords}</span>
              </div>
              <div className="rs-kpi-card">
                <span className="rs-kpi-label">{isAr ? 'سجلات غير مكتملة' : 'Incomplete Records'}</span>
                <span className="rs-kpi-value">{lastExportSummary.incompleteRecords}</span>
              </div>
              <div className="rs-kpi-card">
                <span className="rs-kpi-label">{isAr ? 'سجلات مكررة أو غير صالحة' : 'Duplicate / Invalid'}</span>
                <span className="rs-kpi-value">{lastExportSummary.duplicateOrInvalidRecords}</span>
              </div>
              <div className="rs-kpi-card">
                <span className="rs-kpi-label">{isAr ? 'سجلات اختبار مستبعدة' : 'Excluded Test-Mode'}</span>
                <span className="rs-kpi-value">{lastExportSummary.excludedTestModeRecords}</span>
              </div>
            </div>
            {lastExportSummary.exclusionReasons.length > 0 && (
              <div>
                <strong className="small">{isAr ? 'أسباب الاستبعاد الموثقة:' : 'Documented Exclusion Reasons:'}</strong>
                <ul className="small" style={{ margin: '4px 0 0', paddingInlineStart: '18px' }}>
                  {lastExportSummary.exclusionReasons.map((ex) => (
                    <li key={ex.reasonCode}>
                      <code dir="ltr">{ex.reasonCode}</code> ({ex.count}): {ex.description}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Provisional Sample Target Progress */}
      <section className="rs-card rs-stack" style={{ gap: '8px' }}>
        <div className="rs-actions-row">
          <strong>
            {isAr
              ? `التقدم نحو حجم العينة المبدئي: ${analytics.completePairedRecords} / ${studyConfig.provisionalTargetSample} زوج مكتمل`
              : `Provisional Target Sample Progress: ${analytics.completePairedRecords} / ${studyConfig.provisionalTargetSample} Complete Pairs`}
          </strong>
          <span className="small muted">{targetProgressPct}%</span>
        </div>
        <div className="rs-progress-track">
          <div className="rs-progress-fill" style={{ width: `${targetProgressPct}%` }} />
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          {isAr
            ? 'ملاحظة منهجية: يظل حجم العينة المستهدف (200 مشارك) مبدئيًا لحين تأكيده بتحليل القوة الإحصائية (Power Analysis) واعتماد المشرف.'
            : 'Methodological note: The target sample size (200 participants) remains provisional until confirmed by power analysis and supervisor approval.'}
        </p>
      </section>

      {/* Participant Statistics KPIs */}
      <section className="rs-stack" style={{ gap: '10px' }}>
        <h3 style={{ margin: 0 }}>{isAr ? 'إحصاءات المشاركين' : 'Participant Statistics'}</h3>
        <div className="rs-kpi-grid">
          <div className="rs-kpi-card">
            <span className="rs-kpi-label">{isAr ? 'إجمالي المشاركين' : 'Total Participants'}</span>
            <span className="rs-kpi-value">{analytics.totalParticipants}</span>
          </div>
          <div className="rs-kpi-card">
            <span className="rs-kpi-label">{isAr ? 'بدأوا الدراسة' : 'Started Participants'}</span>
            <span className="rs-kpi-value">{analytics.startedParticipants}</span>
          </div>
          <div className="rs-kpi-card">
            <span className="rs-kpi-label">{isAr ? 'أكملوا الاختبار القبلي' : 'Completed Pre-tests'}</span>
            <span className="rs-kpi-value">{analytics.completedPreTests}</span>
          </div>
          <div className="rs-kpi-card">
            <span className="rs-kpi-label">{isAr ? 'أكملوا الاختبار البعدي' : 'Completed Post-tests'}</span>
            <span className="rs-kpi-value">{analytics.completedPostTests}</span>
          </div>
          <div className="rs-kpi-card">
            <span className="rs-kpi-label">{isAr ? 'السجلات المزدوجة المكتملة' : 'Complete Paired Records'}</span>
            <span className="rs-kpi-value" style={{ color: 'var(--ok, #0a7c5a)' }}>
              {analytics.completePairedRecords}
            </span>
          </div>
          <div className="rs-kpi-card">
            <span className="rs-kpi-label">{isAr ? 'السجلات غير المكتملة' : 'Incomplete Records'}</span>
            <span className="rs-kpi-value" style={{ color: 'var(--muted, #587282)' }}>
              {analytics.incompleteRecords}
            </span>
          </div>
        </div>
      </section>

      {/* Knowledge Results KPIs (Complete Paired Records Only) */}
      <section className="rs-stack" style={{ gap: '10px' }}>
        <h3 style={{ margin: 0 }}>
          {isAr
            ? 'نتائج المعرفة (تُحسب المتوسطات المزدوجة من السجلات المكتملة فقط)'
            : 'Knowledge Results (Paired Means Computed Strictly on Complete Pairs)'}
        </h3>
        <div className="rs-kpi-grid">
          <div className="rs-kpi-card">
            <span className="rs-kpi-label">{isAr ? 'متوسط الاختبار القبلي (%)' : 'Mean Pre-test (%)'}</span>
            <span className="rs-kpi-value">{fmtPct(analytics.meanPrePercentage)}</span>
            <span className="rs-kpi-sub">
              {fmtScore(analytics.meanPreScore)} • SD: {fmtPct(analytics.sdPrePercentage)}
            </span>
          </div>
          <div className="rs-kpi-card">
            <span className="rs-kpi-label">{isAr ? 'متوسط الاختبار البعدي (%)' : 'Mean Post-test (%)'}</span>
            <span className="rs-kpi-value">{fmtPct(analytics.meanPostPercentage)}</span>
            <span className="rs-kpi-sub">
              {fmtScore(analytics.meanPostScore)} • SD: {fmtPct(analytics.sdPostPercentage)}
            </span>
          </div>
          <div className="rs-kpi-card">
            <span className="rs-kpi-label">{isAr ? 'متوسط الفرق المزدوج (بعدي − قبلي)' : 'Mean Paired Difference'}</span>
            <span className="rs-kpi-value" style={{ color: 'var(--teal-dark, #0a7c87)' }}>
              {fmtDiffPct(analytics.meanPairedDifferencePercentage)}
            </span>
            <span className="rs-kpi-sub">
              SD: {fmtPct(analytics.sdPairedDifferencePercentage)}
            </span>
          </div>
          <div className="rs-kpi-card">
            <span className="rs-kpi-label">{isAr ? 'متوسط القبلي لجميع المكتملين' : 'All Pre-tests Baseline'}</span>
            <span className="rs-kpi-value">{fmtPct(analytics.allPreMeanPercentage)}</span>
            <span className="rs-kpi-sub">
              N = {analytics.completedPreTests}
            </span>
          </div>
        </div>

        {/* Methodological & Scoring Transparency Notice */}
        <div className="notice compact" style={{ margin: 0 }}>
          <div>
            <b>{isAr ? 'تنبيه إحصائي:' : 'Statistical Testing Notice:'}</b>{' '}
            {isAr
              ? 'تعرض هذه اللوحة إحصاءات وصفية فقط (المتوسط، الانحراف المعياري، التوزيع) ولا تصدر أي حكم بالدلالة الإحصائية (p-value) قبل إجراء الاختبار المزدوج المناسب (مثل Paired t-test أو Wilcoxon Signed-Rank Test) عبر SPSS أو R بعد تصدير البيانات. كما لا تُستخدم تصنيفات نوعية غير معتمدة (ضعيف/متوسط/جيد/ممتاز).'
              : 'This dashboard presents descriptive statistics only (mean, standard deviation, distributions) and intentionally makes NO statistical significance claims (p-values) until an appropriate paired statistical test (e.g., paired t-test or Wilcoxon signed-rank test) is conducted externally on the exported dataset. Unapproved qualitative bands (Poor/Fair/Good/Excellent) are intentionally omitted.'}
          </div>
          <div className="small muted" style={{ marginTop: '6px' }}>
            {isAr
              ? `سلامة التصحيح: جميع الدرجات تُحسب حصريًا على الخادم الموثوق (Cloud Functions) ولا يوجد مفتاح إجابات في كود المتصفح. السجلات المصححة عبر الخادم: ${analytics.serverScoredCount}.`
              : `Scoring integrity: All scores are computed exclusively on the trusted Cloud Functions backend with zero answer keys in browser code. Server-scored records: ${analytics.serverScoredCount}.`}
          </div>
        </div>
      </section>

      {/* Score Distribution (Paired Pre vs Post) */}
      <section className="rs-card rs-stack" style={{ gap: '10px' }}>
        <div className="rs-actions-row">
          <h3 style={{ margin: 0 }}>
            {isAr ? 'توزيع الدرجات المئوية (الأزواج المكتملة)' : 'Percentage Score Distribution (Complete Pairs)'}
          </h3>
          <div className="row" style={{ gap: '12px', fontSize: '0.8rem' }}>
            <span style={{ color: '#1565a8', fontWeight: 700 }}>
              ■ {isAr ? 'القبلي (Pre)' : 'Pre-test'}
            </span>
            <span style={{ color: '#0a7c5a', fontWeight: 700 }}>
              ■ {isAr ? 'البعدي (Post)' : 'Post-test'}
            </span>
          </div>
        </div>
        <div className="rs-stack" style={{ gap: '8px' }}>
          {analytics.scoreDistribution.map((b) => (
            <div key={b.label} className="rs-dist-row">
              <strong dir="ltr">{b.label}</strong>
              <div className="rs-dist-bars">
                <div
                  className="rs-dist-bar pre"
                  style={{ width: `${Math.max(6, Math.round((b.preCount / maxBucketCount) * 100))}%` }}
                >
                  {b.preCount}
                </div>
                <div
                  className="rs-dist-bar post"
                  style={{ width: `${Math.max(6, Math.round((b.postCount / maxBucketCount) * 100))}%` }}
                >
                  {b.postCount}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Demographic Breakdowns (All 5 Tool I Variables) */}
      <DemographicTable
        title={isAr ? 'النتائج حسب الفئة العمرية' : 'Results by Age Group'}
        rows={analytics.byAgeGroup}
        lang={lang}
      />
      <DemographicTable
        title={isAr ? 'النتائج حسب النوع' : 'Results by Gender'}
        rows={analytics.byGender}
        lang={lang}
      />
      <DemographicTable
        title={isAr ? 'النتائج حسب المستوى التعليمي' : 'Results by Educational Level'}
        rows={analytics.byEducationLevel}
        lang={lang}
      />
      <DemographicTable
        title={isAr ? 'النتائج حسب المحافظة المصرية' : 'Results by Egyptian Governorate'}
        rows={analytics.byGovernorate}
        lang={lang}
      />
      <DemographicTable
        title={isAr ? 'النتائج حسب الاستخدام السابق للمضادات الحيوية' : 'Results by Previous Antibiotic Use'}
        rows={analytics.byPreviousAntibioticUse}
        lang={lang}
      />

      {/* Individual Anonymous Paired Records Table */}
      <section className="rs-card rs-stack" style={{ gap: '10px' }}>
        <h3 style={{ margin: 0 }}>
          {isAr
            ? `جدول السجلات الفردية المجهولة (${filteredRows.length})`
            : `Individual Anonymous Participant Records (${filteredRows.length})`}
        </h3>
        {filteredRows.length === 0 ? (
          <p className="small muted" style={{ margin: 0 }}>
            {isAr ? 'لا توجد سجلات مشاركين بعد في هذا النطاق.' : 'No participant records in this filter scope yet.'}
          </p>
        ) : (
          <div className="rs-table-wrap">
            <table className="rs-table">
              <thead>
                <tr>
                  <th>{isAr ? 'الرمز المجهول' : 'Anonymous Code'}</th>
                  <th>{isAr ? 'الحالة' : 'Status'}</th>
                  <th>{isAr ? 'العمر' : 'Age'}</th>
                  <th>{isAr ? 'النوع' : 'Gender'}</th>
                  <th>{isAr ? 'التعليم' : 'Education'}</th>
                  <th>{isAr ? 'المحافظة' : 'Governorate'}</th>
                  <th>{isAr ? 'استخدام سابق' : 'Prev. Abx'}</th>
                  <th>{isAr ? 'القبلي (%)' : 'Pre (%)'}</th>
                  <th>{isAr ? 'البعدي (%)' : 'Post (%)'}</th>
                  <th>{isAr ? 'التغير (%)' : 'Change (%)'}</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => (
                  <tr key={row.participantCode}>
                    <td dir="ltr" style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                      {row.participantCode}
                    </td>
                    <td>
                      <span className={`badge ${row.isCompletePair ? 'approved' : 'pending_review'}`}>
                        {row.isCompletePair
                          ? isAr
                            ? 'مكتمل (زوج)'
                            : 'Complete Pair'
                          : isAr
                          ? `غير مكتمل (${row.stage})`
                          : `Incomplete (${row.stage})`}
                      </span>
                    </td>
                    <td>
                      {row.background
                        ? getOptionLabel(AGE_GROUP_OPTIONS, row.background.ageGroup, lang)
                        : '—'}
                    </td>
                    <td>
                      {row.background
                        ? getOptionLabel(GENDER_OPTIONS, row.background.gender, lang)
                        : '—'}
                    </td>
                    <td>
                      {row.background
                        ? getOptionLabel(EDUCATION_LEVEL_OPTIONS, row.background.educationLevel, lang)
                        : '—'}
                    </td>
                    <td>
                      {row.background ? getGovernorateLabel(row.background.governorate, lang) : '—'}
                    </td>
                    <td>
                      {row.background
                        ? getOptionLabel(
                            PREVIOUS_ANTIBIOTIC_USE_OPTIONS,
                            row.background.previousAntibioticUse,
                            lang
                          )
                        : '—'}
                    </td>
                    <td>{fmtPct(row.prePercentage)}</td>
                    <td>{fmtPct(row.postPercentage)}</td>
                    <td style={{ fontWeight: 700 }}>{fmtDiffPct(row.knowledgeChangePercentage)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
