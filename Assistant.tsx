import { pick } from './types';
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLang } from './i18n';
import { useAuth } from './authContext';
import { useApproved } from './medicinesApi';
import { useSyncedHealthProfile } from './allergyData';
import { useSyncedSchedules } from './trackerData';
import {
  buildPassages,
  classify,
  respond,
  extractAnswerPlainText,
  isDirectVerifiedMatch,
} from './assistantLogic';
import {
  askGemini,
  AiBackendUnavailableError,
  ChatMessage,
  cleanAssistantMarkdown,
  isAiBackendAvailable,
  isCustomApiKey,
} from './geminiApi';
import {
  isVoiceRecognitionSupported,
  speakText,
  startVoiceRecognition,
  stopSpeech,
  VoiceRecognitionHandle,
} from './speechService';
import {
  detectPatientActionIntent,
  extractAiToolCallFromResponse,
  DetectedActionIntent,
} from './aiActionRegistry';
import {
  applyEditedFieldsToProposal,
  createPendingActionProposal,
  executeConfirmedAiAction,
  executeReadOnlyAiAction,
} from './aiActionExecutor';
import {
  analyzeUploadedMedicalDocument,
  compressMedicalImageFile,
  validateMedicalUploadFile,
} from './aiDocumentProcessor';
import {
  buildOpenEgyptianOfflineFallback,
  buildPermittedPatientContextPrompt,
  EnhancedChatUiMessage,
  generateContextualSiteReply,
  getSmartAssistantActionChips,
  useSyncedAiConversation,
} from './aiConversationContext';
import AiActionConfirmationCard from './AiActionConfirmationCard';

const CHIPS: Record<string, string[]> = {
  ar: [
    'هو المضاد الحيوي بيعالج البرد والأنفلونزا؟',
    'إيه خطورة حقنة البرد (مجموعة البرد)؟',
    'ينفع أوقف المضاد أول ما أحس إني خفيت؟',
    'أعمل إيه لو نسيت جرعة المضاد الحيوي؟',
    'شرب اللبن بيبطل مفعول المضاد الحيوي؟',
    'إزاي أحفظ المضاد الحيوي الشراب بتاع الأطفال؟',
    'المضاد الحيوي بيعمل إسهال؟ وإيه فايدة الزبادي؟',
    'هل المضاد الحيوي بيأثر على حبوب منع الحمل؟',
    'إيه أحسن مضاد حيوي لوجع الضرس والأسنان؟',
  ],
  en: [
    'Do antibiotics treat colds or flu?',
    'What are the dangers of cold shot mixtures?',
    'Can I stop taking antibiotics when I feel better?',
    'What should I do if I miss a dose?',
    'Does milk interact with antibiotics?',
    'How do I store pediatric antibiotic suspensions?',
    'Do antibiotics cause diarrhea, and how does yogurt help?',
    'Do antibiotics reduce birth control pill efficacy?',
    'Do antibiotics cure toothaches and dental pain?',
  ],
  de: [
    'Helfen Antibiotika bei Erkältung oder Grippe?',
    'Welche Gefahren bergen Erkältungsspritzen-Mischungen?',
    'Darf ich das Antibiotikum absetzen, sobald es mir besser geht?',
    'Was tun, wenn ich eine Einnahme vergessen habe?',
    'Gibt es Wechselwirkungen zwischen Milch und Antibiotika?',
    'Wie lagere ich Antibiotika-Suspensionen für Kinder richtig?',
    'Verursachen Antibiotika Durchfall und hilft Joghurt?',
    'Beeinträchtigen Antibiotika die Wirkung der Antibabypille?',
    'Helfen Antibiotika gegen Zahnschmerzen?',
  ],
  fr: [
    'Les antibiotiques soignent-ils le rhume ou la grippe ?',
    'Quels sont les dangers des injections miracles contre le rhume ?',
    'Puis-je arrêter l’antibiotique dès que je me sens mieux ?',
    'Que faire si j’oublie une dose d’antibiotique ?',
    'Le lait interagit-il avec certains antibiotiques ?',
    'Comment conserver un sirop antibiotique pédiatrique ?',
    'Les antibiotiques causent-ils la diarrhée ?',
    'Les antibiotiques diminuent-ils l’effet de la pilule contraceptive ?',
    'Les antibiotiques guérissent-ils les maux de dents ?',
  ],
  es: [
    '¿Los antibióticos curan el resfriado o la gripe?',
    '¿Cuáles son los peligros de las inyecciones mezcladas para el resfriado?',
    '¿Puedo suspender el antibiótico cuando me sienta mejor?',
    '¿Qué debo hacer si olvido una dosis?',
    '¿La leche interactúa con los antibióticos?',
    '¿Cómo almacenar las suspensiones pediátricas de antibióticos?',
    '¿Los antibióticos causan diarrea y cómo ayuda el yogur?',
    '¿Los antibióticos reducen la eficacia de los anticonceptivos?',
    '¿Los antibióticos curan el dolor de muelas?',
  ],
};

function FormattedClinicalText({ text }: { text: string }) {
  const cleaned = cleanAssistantMarkdown(text);
  const blocks = cleaned.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);

  return (
    <div style={{ display: 'grid', gap: '8px', lineHeight: 1.75, fontSize: '0.95rem', marginTop: '4px' }}>
      {blocks.map((block, bIdx) => {
        const isWarnBlock = block.startsWith('⚠️') || block.startsWith('🚨');
        const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);

        if (isWarnBlock) {
          return (
            <div
              key={bIdx}
              style={{
                background: '#fffbeb',
                border: '1px solid #fde68a',
                borderInlineStart: '4px solid #f59e0b',
                borderRadius: '10px',
                padding: '10px 12px',
                color: '#78350f',
              }}
            >
              {lines.map((line, lIdx) => (
                <div
                  key={lIdx}
                  style={{
                    fontWeight: lIdx === 0 ? 700 : 400,
                    marginBottom: lIdx < lines.length - 1 ? '4px' : 0,
                  }}
                >
                  {line}
                </div>
              ))}
            </div>
          );
        }

        return (
          <div key={bIdx} style={{ display: 'grid', gap: '4px' }}>
            {lines.map((line, lIdx) => {
              const isNumbered = /^\d+\.\s/.test(line);
              const isBullet = line.startsWith('•') || line.startsWith('-');
              const colonIdx = line.indexOf(':');

              if (isNumbered) {
                return (
                  <div
                    key={lIdx}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #d3e4ea',
                      borderRadius: '8px',
                      padding: '8px 12px',
                      color: '#0f172a',
                    }}
                  >
                    {colonIdx > 0 && colonIdx < 65 ? (
                      <>
                        <strong style={{ color: '#0b3c5d' }}>{line.slice(0, colonIdx + 1)}</strong>
                        <span>{line.slice(colonIdx + 1)}</span>
                      </>
                    ) : (
                      <strong style={{ color: '#0b3c5d' }}>{line}</strong>
                    )}
                  </div>
                );
              }

              if (isBullet) {
                return (
                  <div key={lIdx} style={{ paddingInlineStart: '8px', color: '#1e293b' }}>
                    {colonIdx > 0 && colonIdx < 50 ? (
                      <>
                        <strong style={{ color: '#0b3c5d' }}>{line.slice(0, colonIdx + 1)}</strong>
                        <span>{line.slice(colonIdx + 1)}</span>
                      </>
                    ) : (
                      line
                    )}
                  </div>
                );
              }

              return (
                <p
                  key={lIdx}
                  style={{
                    margin: 0,
                    fontWeight: lIdx === 0 && lines.length > 1 && line.endsWith(':') ? 700 : 400,
                    color: lIdx === 0 && line.endsWith(':') ? '#0b3c5d' : '#12303f',
                  }}
                >
                  {line}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export default function Assistant() {
  const { t, lang } = useLang();
  const isAr = lang === 'ar';
  const { user } = useAuth();
  const { profile, setProfile } = useSyncedHealthProfile();
  const { schedules, setSchedules, prescriptions, setPrescriptions } = useSyncedSchedules();
  const { items } = useApproved();
  const meds = useMemo(() => items ?? [], [items]);
  const passages = useMemo(() => buildPassages(meds), [meds]);

  const { messages: msgs, setMessages: setMsgs } = useSyncedAiConversation(user?.uid);

  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [listening, setListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const stopListenRef = useRef<VoiceRecognitionHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const end = useRef<HTMLDivElement>(null);

  const smartActionChips = useMemo(() => getSmartAssistantActionChips(lang), [lang]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [msgs, loading, uploadProgress]);

  useEffect(() => {
    return () => {
      stopSpeech();
      stopListenRef.current?.stop();
      stopListenRef.current = null;
    };
  }, []);

  function dispatchDetectedAction(
    actionIntent: DetectedActionIntent,
    date: string,
    shouldSpeakReply: boolean,
    customLeadText?: string
  ): boolean {
    if (!actionIntent.matched) return false;

    if (actionIntent.safetyRefusal) {
      const refusalText = isAr
        ? actionIntent.safetyRefusal.messageAr
        : actionIntent.safetyRefusal.messageEn;
      setMsgs((m) => [
        ...m,
        { id: `msg-${Date.now()}-refusal`, who: 'bot', text: refusalText, date, isAi: true },
      ]);
      setLoading(false);
      if (shouldSpeakReply) speakText(refusalText, lang);
      return true;
    }

    if (actionIntent.needsClarification) {
      const clarifyText = isAr
        ? actionIntent.clarificationQuestionAr || 'قولي بس التفاصيل الناقصة وأنا أعملهالك فوراً.'
        : actionIntent.clarificationQuestionEn || 'Please clarify the required details.';
      setMsgs((m) => [
        ...m,
        { id: `msg-${Date.now()}-clarify`, who: 'bot', text: clarifyText, date, isAi: true },
      ]);
      setLoading(false);
      if (shouldSpeakReply) speakText(clarifyText, lang);
      return true;
    }

    if (actionIntent.actionType && actionIntent.riskLevel === 'read_only') {
      const readResult = executeReadOnlyAiAction({
        actionType: actionIntent.actionType,
        authenticatedUid: user?.uid,
        profile,
        schedules,
        prescriptions,
        lang,
      });
      const replyText = isAr ? readResult.messageAr : readResult.messageEn;
      setMsgs((m) => [
        ...m,
        {
          id: `msg-${Date.now()}-read`,
          who: 'bot',
          text: replyText,
          date,
          isAi: true,
          isSystemActionResult: true,
          actionResultSuccess: readResult.success,
        },
      ]);
      setLoading(false);
      if (shouldSpeakReply) speakText(replyText, lang);
      return true;
    }

    if (actionIntent.actionType && actionIntent.args) {
      const proposal = createPendingActionProposal({
        actionType: actionIntent.actionType,
        args: actionIntent.args,
        profile,
        schedules,
        prescriptions,
      });
      const leadText =
        customLeadText ||
        (isAr
          ? actionIntent.conversationalLeadAr ||
            'من عنيا ليك! جهزتلك الطلب ده عشان تراجعه، بص عليه ودوس «أيوه، أكد واحفظ» عشان يتسجل في ملفك:'
          : actionIntent.conversationalLeadEn ||
            'I have prepared this action for your review. Please verify the details below and click "Confirm and Save":');
      setMsgs((m) => [
        ...m,
        {
          id: `msg-${Date.now()}-proposal`,
          who: 'bot',
          text: leadText,
          date,
          isAi: true,
          actionProposal: proposal,
        },
      ]);
      setLoading(false);
      if (shouldSpeakReply) speakText(leadText, lang);
      return true;
    }

    return false;
  }

  async function ask(raw: string, shouldSpeakReply = autoSpeak) {
    const text = raw.trim().slice(0, 2000);
    if (!text || loading) return;

    if (text === '__UPLOAD_DOCUMENT__') {
      fileInputRef.current?.click();
      return;
    }

    const date = new Date().toLocaleDateString(isAr ? 'ar-EG' : 'en-GB');
    setMsgs((m) => [...m, { id: `msg-${Date.now()}-u`, who: 'me', text, date }]);
    setQ('');
    setLoading(true);

    // 1) Check Fast Local Egyptian Colloquial + English Action Engine FIRST
    const lastMedContext =
      prescriptions[0]?.medicineName ||
      schedules[0]?.medicineName ||
      profile.medications[0]?.drugName;
    const actionIntent = detectPatientActionIntent(text, lang, lastMedContext);
    if (actionIntent.matched && dispatchDetectedAction(actionIntent, date, shouldSpeakReply)) {
      return;
    }

    // 2) Check Immediate Life-Threatening Emergency or Prompt Injection Guard
    const safetyVerdict = classify(text);
    const localReply = respond(passages, meds, text);
    if (safetyVerdict === 'emergency') {
      const botMsg: EnhancedChatUiMessage = {
        id: `msg-${Date.now()}-emerg`,
        who: 'bot',
        reply: localReply,
        date,
        isAi: false,
      };
      setMsgs((m) => [...m, botMsg]);
      setLoading(false);
      if (shouldSpeakReply) speakText(extractAnswerPlainText(botMsg, lang), lang);
      return;
    }

    // 2.5) Run Instant Multi-Turn Contextual Engine (<10ms) across site data & conversation history
    const contextualResult = generateContextualSiteReply({
      userText: text,
      msgs,
      meds,
      profile,
      lang,
      localReply,
    });

    // Only show medicine chips when the user's question explicitly matched a medical condition or drug!
    const matchedLinks =
      contextualResult.handledFast && contextualResult.links && contextualResult.links.length > 0
        ? contextualResult.links
        : undefined;

    // Always route through the Live Internet + Cloud AI Engine first (no canned short-circuiting!)

    // 3) Call Conversational AI (speaks Egyptian Colloquial Arabic + can emit [[ACTION_CALL: ...]] for any free-form command!)
    try {
      const history: ChatMessage[] = msgs.map((m) => ({
        who: m.who,
        text: extractAnswerPlainText(m, lang),
      }));
      const isMedicalQuestion =
        contextualResult.handledFast ||
        /(دوا|دواء|مضاد|جرعه|جرعة|مرض|حساسيه|حساسية|سجل|ضيف|منبه|روشته|روشتة|تحليل|مزرعه|مزرعة|ملفي|الم|وجع|كحه|كحة|سخونيه|سخونية|صداع|مغص|اسهال|إسهال|امساك|إمساك|حموضه|حموضة|ضغط|سكر|حمل|حامل|رضاعه|رضاعة|طفل|ابني|بنتي|كيلو|التهاب|عدوي|عدوى|بكتيريا|فيروس|برشام|حقنه|حقنة|شراب|مرهم|كريم|قطره|قطرة|فيتامين|انيميا|أنيميا)/i.test(
          text
        );
      const patientContext = isMedicalQuestion
        ? buildPermittedPatientContextPrompt({
            profile,
            schedules,
            prescriptions,
            lang,
            localVerifiedReply: isDirectVerifiedMatch(localReply) ? localReply : null,
            topicMemory: contextualResult.topicMemory,
          })
        : '';
      const enrichedQuestion = patientContext ? `${text}\n\n${patientContext}` : text;

      const rawAiResponse = await askGemini(enrichedQuestion, history, text);
      const { cleanReplyText, detectedIntent } = extractAiToolCallFromResponse(rawAiResponse);

      if (
        detectedIntent &&
        detectedIntent.matched &&
        dispatchDetectedAction(detectedIntent, date, shouldSpeakReply, cleanReplyText)
      ) {
        return;
      }

      const finalText = cleanReplyText || rawAiResponse;
      const botMsg: EnhancedChatUiMessage = {
        id: `msg-${Date.now()}-ai`,
        who: 'bot',
        text: finalText,
        date,
        isAi: true,
        ...(matchedLinks && matchedLinks.length > 0 ? { links: matchedLinks } : {}),
      };
      setMsgs((m) => [...m, botMsg]);
      setLoading(false);
      if (shouldSpeakReply) speakText(finalText, lang);
      return;
    } catch (err) {
      if (err instanceof AiBackendUnavailableError) {
        // No server-side AI backend is connected. Say so plainly instead of
        // sending the question anywhere else or inventing an answer.
        const noticeText = contextualResult.handledFast
          ? contextualResult.replyText
          : isAr
            ? 'المساعد الذكي مش متاح دلوقتي: الخادم اللي بيشغّل الإجابات مش متوصل. مش هبعت سؤالك لأي مكان تاني، ومش هخترع لك إجابة. جرّب تاني بعد شوية.'
            : 'The AI assistant is unavailable: its server backend is not connected. I will not send your question anywhere else, and I will not invent an answer. Please try again later.';
        setMsgs((m) => [
          ...m,
          {
            id: `msg-${Date.now()}-noai`,
            who: 'bot',
            text: noticeText,
            date,
            isAi: true,
            isNotice: !contextualResult.handledFast,
          },
        ]);
        setLoading(false);
        return;
      }
      console.warn('AI fallback to local reply:', err);
    }

    // 4) Offline Fallback (uses contextualResult if available, or open-domain Egyptian fallback — NEVER antibiotic-only R.NONE!)
    const colloquialFallback = contextualResult.handledFast
      ? contextualResult.replyText
      : buildOpenEgyptianOfflineFallback(text, lang);
    const botMsg: EnhancedChatUiMessage = {
      id: `msg-${Date.now()}-fallback`,
      who: 'bot',
      text: colloquialFallback,
      date,
      isAi: true,
      ...(matchedLinks && matchedLinks.length > 0 ? { links: matchedLinks } : {}),
    };
    setMsgs((m) => [...m, botMsg]);
    setLoading(false);
    if (shouldSpeakReply) speakText(colloquialFallback, lang);
  }

  async function handleFileAttachment(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || loading) return;

    const date = new Date().toLocaleDateString(isAr ? 'ar-EG' : 'en-GB');
    const validation = validateMedicalUploadFile(file);
    if (!validation.valid) {
      setMsgs((m) => [
        ...m,
        {
          id: `msg-${Date.now()}-file-err`,
          who: 'bot',
          text: isAr ? validation.errorAr : validation.errorEn,
          date,
          isAi: true,
        },
      ]);
      return;
    }

    setLoading(true);
    setUploadProgress(20);

    try {
      const compressed = await compressMedicalImageFile(file);
      setUploadProgress(55);

      setMsgs((m) => [
        ...m,
        {
          id: `msg-${Date.now()}-file-user`,
          who: 'me',
          text: isAr
            ? `📎 رفعت صورة/مستند: ${validation.sanitizedFileName}`
            : `📎 Attached medical document: ${validation.sanitizedFileName}`,
          attachmentPreviewUrl: compressed.previewDataUrl,
          attachmentFileName: validation.sanitizedFileName,
          date,
        },
      ]);

      const analysis = await analyzeUploadedMedicalDocument({
        base64Data: compressed.base64Data,
        previewDataUrl: compressed.previewDataUrl,
        fileName: validation.sanitizedFileName,
        mimeType: compressed.mimeType,
        fileSize: compressed.compressedSize,
        lang,
      });
      setUploadProgress(90);

      const proposal = createPendingActionProposal({
        actionType: 'save_medical_document',
        args: {
          title: analysis.title,
          category: analysis.category,
          fileName: analysis.fileName,
          mimeType: analysis.mimeType,
          fileSize: analysis.fileSize,
          previewDataUrl: analysis.previewDataUrl,
          extractedSummary: isAr ? analysis.extractedSummaryAr : analysis.extractedSummaryEn,
          extractedFields: analysis.extractedFields,
          unreadableFields: analysis.unreadableFields,
          extractedPrescriptions: analysis.extractedPrescriptions,
          saveExtractedPrescriptions: true,
        },
        profile,
        schedules,
        prescriptions,
        previewImageUrl: compressed.previewDataUrl,
        rawFileForUpload: file,
        base64DataForUpload: compressed.base64Data,
      });

      setMsgs((m) => [
        ...m,
        {
          id: `msg-${Date.now()}-doc-proposal`,
          who: 'bot',
          text: isAr
            ? `قرأتلك الصورة اللي رفعتها! ${analysis.extractedSummaryAr}`
            : analysis.extractedSummaryEn,
          date,
          isAi: true,
          actionProposal: proposal,
        },
      ]);
    } catch (err) {
      console.error('Document analysis error:', err);
      setMsgs((m) => [
        ...m,
        {
          id: `msg-${Date.now()}-doc-fail`,
          who: 'bot',
          text: isAr
            ? '⚠️ معلش، معرفتش أقرأ الصورة دي كويس. جرب تصورها تاني في إضاءة أوضح.'
            : '⚠️ Could not analyze the attached image. Please try again with a clearer image.',
          date,
          isAi: true,
        },
      ]);
    } finally {
      setUploadProgress(null);
      setLoading(false);
    }
  }

  async function handleConfirmProposal(
    proposalId: string,
    editedFields?: Record<string, string>
  ) {
    const targetMsg = msgs.find((m) => m.actionProposal?.id === proposalId);
    if (!targetMsg || !targetMsg.actionProposal) return;

    const effectiveProposal = editedFields
      ? applyEditedFieldsToProposal(
          targetMsg.actionProposal,
          editedFields,
          profile,
          schedules,
          prescriptions
        )
      : targetMsg.actionProposal;

    const execResult = await executeConfirmedAiAction({
      proposal: effectiveProposal,
      authenticatedUid: user?.uid,
      confirmedByPatient: true,
      currentProfile: profile,
      currentSchedules: schedules,
      currentPrescriptions: prescriptions,
      onProfileUpdated: (nextP) => setProfile(nextP),
      onSchedulesUpdated: (nextS) => setSchedules(nextS),
      onPrescriptionsUpdated: (nextRx) => setPrescriptions(nextRx),
    });

    setMsgs((prev) =>
      prev.map((m) => {
        if (m.actionProposal?.id !== proposalId) return m;
        return {
          ...m,
          actionProposal: {
            ...effectiveProposal,
            status: execResult.success ? 'confirmed_saved' : 'failed',
            resultMessageAr: execResult.messageAr,
            resultMessageEn: execResult.messageEn,
          },
        };
      })
    );
  }

  function handleCancelProposal(proposalId: string) {
    setMsgs((prev) =>
      prev.map((m) => {
        if (m.actionProposal?.id !== proposalId || !m.actionProposal) return m;
        return {
          ...m,
          actionProposal: {
            ...m.actionProposal,
            status: 'cancelled',
            resultMessageAr: 'خلاص تمام، لغيت العملية ومتحفظش أي تغيير.',
            resultMessageEn: 'Action cancelled. No changes were saved to your account.',
          },
        };
      })
    );
  }

  function toggleVoiceMic() {
    if (listening) {
      stopListenRef.current?.stop();
      stopListenRef.current = null;
      setListening(false);
      return;
    }

    if (!isVoiceRecognitionSupported()) {
      setVoiceNote(
        isAr
          ? 'متصفحك الحالي مش بيدعم المايك المباشر. جرب تفتح من Chrome أو Edge أو Safari.'
          : 'Your browser does not support Web Speech Recognition. Please use Chrome, Edge, or Safari.'
      );
      return;
    }

    stopListenRef.current?.stop();
    setVoiceNote(
      isAr
        ? '🎙️ اتكلم دلوقتي بالعامية المصرية براحتك... أنا سامعك'
        : '🎙️ Speak now... Listening for questions or health profile commands'
    );
    setListening(true);

    stopListenRef.current = startVoiceRecognition(
      lang,
      (transcript) => {
        stopListenRef.current = null;
        setListening(false);
        setVoiceNote('');
        if (transcript.trim()) {
          setQ(transcript);
          ask(transcript, true);
        }
      },
      (errMsg) => {
        stopListenRef.current = null;
        setListening(false);
        setVoiceNote(errMsg);
      },
      () => {
        stopListenRef.current = null;
        setListening(false);
      }
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    ask(q);
  };

  // Chip labels ship with decorative emoji; an emoji used as an icon is what the
  // user keeps calling amateur, and where no emoji font exists it draws a box.
  const plainChip = (label: string) =>
    label
      .replace(
        /[\u{1F000}-\u{1FAFF}\u{2190}-\u{21FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu,
        ''
      )
      .replace(/\s+/g, ' ')
      .trim();

  return (
    <main className="asst-page">
      <div className="asst-top">
        <div className="asst-top-text">
          <h1>{isAr ? 'المساعد الصحي' : t('asstTitle')}</h1>
          <p>
            {isAr
              ? 'اسألني عن دوا أو جرعة أو روشتة، أو قولي أسجل حساسيتك وأدويَتك.'
              : 'Ask about a medicine, a dose or a prescription, or tell me to save an allergy.'}
          </p>
        </div>
        <div className="asst-top-actions">
          <button
            type="button"
            className={`asst-icon-btn${autoSpeak ? ' is-on' : ''}`}
            onClick={() => {
              if (autoSpeak) stopSpeech();
              setAutoSpeak((v) => !v);
            }}
            aria-label={isAr ? 'نطق الإجابات بالصوت' : 'Read answers aloud'}
            title={isAr ? 'نطق الإجابات بالصوت' : 'Read answers aloud'}
            aria-pressed={autoSpeak}
          >
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 9.5h3.2L12 5.6v12.8L7.2 14.5H4z" />
              <path d="M16 9.2a4 4 0 0 1 0 5.6" />
              <path d="M18.6 6.6a7.5 7.5 0 0 1 0 10.8" />
            </svg>
          </button>
          <Link
            to="/health-profile"
            className="asst-icon-btn"
            aria-label={isAr ? 'ملفي الصحي' : 'Health profile'}
            title={isAr ? 'ملفي الصحي' : 'Health profile'}
          >
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="8.2" r="3.4" />
              <path d="M4.9 20c.6-3.6 3.6-5.6 7.1-5.6s6.5 2 7.1 5.6" />
            </svg>
          </Link>
        </div>
      </div>

      {voiceNote && (
        <div className="notice tip" style={{ padding: '10px 14px', borderRadius: '10px' }}>
          {voiceNote}
        </div>
      )}

      <section className="asst-chat" aria-label={t('asstTitle')}>
        <div className="asst-thread" aria-live="polite">
          {msgs.length === 0 && (
            <div className="asst-empty">
              <span className="asst-empty-mark" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 12.2c0 3.6-3.6 6.4-8 6.4-.9 0-1.8-.1-2.6-.3L4.6 20l1.1-3.2C4.5 15.6 4 14 4 12.2 4 8.6 7.6 5.8 12 5.8s8 2.8 8 6.4Z" />
                </svg>
              </span>
              <b>{isAr ? 'اسألني أي حاجة' : 'Ask me anything'}</b>
              <p>
                {isAr
                  ? 'دواء، جرعة، روشتة، حساسية، أو منبه. اكتب تحت أو دوس على واحد من الاقتراحات.'
                  : 'A medicine, a dose, a prescription, an allergy or a reminder. Type below or pick a suggestion.'}
              </p>
              <div className="asst-suggest">
                {smartActionChips.slice(0, 4).map((sc) => (
                  <button
                    key={sc.label}
                    type="button"
                    className="asst-suggest-chip"
                    onClick={() => ask(sc.prompt)}
                    disabled={loading}
                  >
                    {plainChip(sc.label)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {msgs.map((m, i) => {
            if (m.isNotice) {
              return (
                <div key={m.id || i} className="msg bot notice-msg" role="status">
                  <div className="notice-head">
                    {isAr ? 'المساعد الذكي مش متاح' : 'Assistant unavailable'}
                  </div>
                  <div>{m.text}</div>
                </div>
              );
            }
            if (m.who === 'me') {
              return (
                <div key={m.id || i} className="msg me">
                  {m.attachmentPreviewUrl && (
                    <div style={{ marginBottom: '6px' }}>
                      <img
                        src={m.attachmentPreviewUrl}
                        alt={m.attachmentFileName || 'Attachment'}
                        style={{
                          maxWidth: '220px',
                          maxHeight: '160px',
                          borderRadius: '8px',
                          border: '1px solid rgba(255,255,255,0.4)',
                          display: 'block',
                        }}
                      />
                    </div>
                  )}
                  <div>{m.text}</div>
                </div>
              );
            }

            const plainForSpeech = extractAnswerPlainText(m, lang);

            if (m.isAi && (m.text || m.actionProposal)) {
              return (
                <div key={m.id || i} className="msg bot ai-reply">
                  <div
                    className="row"
                    style={{
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '6px',
                    }}
                  >
                    <span
                      className="badge"
                      style={{
                        background: m.actionProposal
                          ? '#fef3c7'
                          : m.isSystemActionResult
                            ? '#dcfce7'
                            : '#e0f2fe',
                        color: m.actionProposal
                          ? '#92400e'
                          : m.isSystemActionResult
                            ? '#166534'
                            : '#0369a1',
                        fontWeight: 700,
                        fontSize: '0.82rem',
                      }}
                    >
                      {m.actionProposal
                        ? isAr
                          ? 'إجراء جاهز للتأكيد في حسابك'
                          : 'Proposed health action — confirmation required'
                        : m.isSystemActionResult
                          ? isAr
                            ? 'بيانات متسجلة في ملفك الصحي'
                            : 'Saved patient health record'
                          : isAr
                            ? 'مساعدك الصيدلاني الذكي'
                            : 'Structured medical answer'}
                    </span>
                    {plainForSpeech && (
                      <button
                        type="button"
                        className="chip"
                        onClick={() => speakText(plainForSpeech, lang)}
                        title={isAr ? 'اسمع الإجابة بالصوت' : 'Listen to answer'}
                      >
                        {isAr ? 'اسمع الإجابة' : 'Listen'}
                      </button>
                    )}
                  </div>
                  {m.text && <FormattedClinicalText text={m.text} />}
                  {m.actionProposal && (
                    <AiActionConfirmationCard
                      proposal={m.actionProposal}
                      lang={lang}
                      onConfirm={handleConfirmProposal}
                      onCancel={handleCancelProposal}
                    />
                  )}
                  {m.links && m.links.length > 0 && (
                    <div
                      className="row wrapRow"
                      style={{
                        gap: '6px',
                        marginTop: '10px',
                        paddingTop: '8px',
                        borderTop: '1px solid #d3e4ea',
                      }}
                    >
                      {m.links.map((l, k) => (
                        <Link
                          key={l.to + k}
                          to={l.to}
                          className="chip"
                          style={{
                            textDecoration: 'none',
                            background: '#ffffff',
                            borderColor: '#0a6b7c',
                            color: '#0a7c87',
                            fontWeight: 700,
                            fontSize: '0.84rem',
                          }}
                        >
                          {pick(l.label, lang)}
                        </Link>
                      ))}
                    </div>
                  )}
                  <div className="src" style={{ marginTop: '8px' }}>
                    {t('asstChecked')} {m.date}
                  </div>
                </div>
              );
            }

            const r = m.reply;
            if (!r) return null;
            return (
              <div
                key={m.id || i}
                className={`msg bot ${r.kind === 'text' && (r.tone === 'warn' || r.tone === 'alert') ? 'warn' : ''}`}
                role={r.kind === 'text' && r.tone === 'alert' ? 'alert' : undefined}
              >
                <div
                  className="row"
                  style={{
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '6px',
                  }}
                >
                  <span
                    className="badge"
                    style={{
                      background: '#dcfce7',
                      color: '#166534',
                      fontWeight: 700,
                      fontSize: '0.82rem',
                    }}
                  >
                    {isAr ? 'إرشادات الطوارئ والسلامة' : 'Verified Safety Protocol'}
                  </span>
                  <button
                    type="button"
                    className="chip"
                    onClick={() => speakText(plainForSpeech, lang)}
                  >
                    {isAr ? 'اسمع الإجابة' : 'Listen'}
                  </button>
                </div>
                <FormattedClinicalText text={plainForSpeech} />
                <div className="src" style={{ marginTop: '6px' }}>
                  {t('asstChecked')} {m.date}
                </div>
              </div>
            );
          })}

          {uploadProgress !== null && (
            <div className="msg bot loading-msg">
              <div style={{ fontWeight: 700, marginBottom: '4px' }}>
                
                {isAr
                  ? `بقرألك الصورة وبجهز البيانات (${uploadProgress}%)...`
                  : `Analyzing medical document (${uploadProgress}%)...`}
              </div>
              <div
                style={{
                  height: '6px',
                  background: '#e2e8f0',
                  borderRadius: '999px',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${uploadProgress}%`,
                    height: '100%',
                    background: '#0284c7',
                    transition: 'width 0.25s ease',
                  }}
                />
              </div>
            </div>
          )}

          {loading && uploadProgress === null && (
            <div className="msg bot loading-msg">
              <span className="dot-pulse">● ● ●</span>{' '}
              {isAr ? 'ثانية واحدة بجهزلك الرد...' : 'Preparing response...'}
            </div>
          )}
          <div ref={end} />
        </div>

        {/* Smart Personal Health Action Chips */}
        {msgs.length > 0 && (
        <div className="asst-chips">
          {smartActionChips.map((sc) => (
            <button
              key={sc.label}
              type="button"
              className="chip"
              onClick={() => ask(sc.prompt)}
              disabled={loading}
              style={{
                background: sc.isUploadTrigger ? '#e0f2fe' : '#f0fdf4',
                borderColor: sc.isUploadTrigger ? '#0284c7' : '#16a34a',
                color: sc.isUploadTrigger ? '#0369a1' : '#15803d',
                fontWeight: 700,
              }}
            >
              {plainChip(sc.label)}
            </button>
          ))}
        </div>
        )}

        {/* General Awareness Question Chips */}
        {msgs.length > 0 && (
        <div className="asst-chips">
          {(CHIPS[lang] || CHIPS.en).map((c) => (
            <button
              key={c}
              type="button"
              className="chip"
              onClick={() => ask(c)}
              disabled={loading}
            >
              {plainChip(c)}
            </button>
          ))}
        </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          style={{ display: 'none' }}
          onChange={handleFileAttachment}
        />

        <form className="asst-composer" onSubmit={submit}>
          <button
            type="button"
            className="asst-icon-btn"
            onClick={() => fileInputRef.current?.click()}
            title={
              isAr
                ? 'ارفع صورة روشتة أو تحليل أو تقرير طبي'
                : 'Attach prescription, lab result, or medical report'
            }
            aria-label={isAr ? 'إرفاق صورة' : 'Attach an image'}
            disabled={loading}
          >
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20.5 11.5 12 20a5 5 0 0 1-7.1-7.1l8.2-8.2a3.4 3.4 0 0 1 4.8 4.8l-8.1 8.1a1.7 1.7 0 0 1-2.4-2.4l7.3-7.3" />
            </svg>
          </button>
          <button
            type="button"
            className={`asst-icon-btn${listening ? ' is-recording' : ''}`}
            onClick={toggleVoiceMic}
            title={isAr ? 'اتكلم بالمايك' : 'Speak with microphone'}
            aria-label={isAr ? 'اتكلم بالمايك' : 'Speak with microphone'}
          >
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="9" y="3.2" width="6" height="10.6" rx="3" />
              <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" />
              <path d="M12 18v2.6" />
            </svg>
          </button>
          <input
            value={q}
            maxLength={2000}
            onChange={(e) => setQ(e.target.value)}
            placeholder={
              isAr
                ? 'اسألني في أي سؤال طبي أو عام أو اطلب أمر بالمصري (سجل حساسية، ظبط منبه، اقرأ تحليل أو روشتة)...'
                : 'Ask a question or give a command (e.g., Add penicillin allergy, Remind me at 8 AM)...'
            }
            aria-label={t('asstPlaceholder')}
            disabled={loading}
          />
          <button type="submit" className="asst-send" disabled={loading || !q.trim()}>
            {loading ? '···' : isAr ? 'ابعت' : t('asstSend')}
          </button>
        </form>
      </section>
      <p className="asst-scope">{t('asstScope')}</p>
    </main>
  );
}
