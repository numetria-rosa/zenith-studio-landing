import { nextOpening } from "../hours";
import type { Language } from "./types";

/* Replies that go out without the model: a handoff holding message, and the answers to a passport or card
   number, an image or document, a voice note, and STOP / START. The five core languages (CLAUDE.md section 1), plus the five
   travel agencies also have. Only the English has been reviewed: no other wording has been checked by a native speaker yet. */

export const HOLDING_MESSAGES: Record<Language, string> = {
  en: "Thanks for your message. Someone from our team will get back to you shortly.",
  ar: "شكرًا لرسالتك. سيتواصل معك أحد أفراد فريقنا قريبًا.",
  tr: "Mesajınız için teşekkürler. Ekibimizden biri kısa süre içinde size dönecek.",
  ur: "آپ کے پیغام کا شکریہ۔ ہماری ٹیم کا کوئی رکن جلد آپ سے رابطہ کرے گا۔",
  fr: "Merci pour votre message. Un membre de notre équipe vous répondra très prochainement.",
  es: "Gracias por su mensaje. Una persona de nuestro equipo le responderá en breve.",
  de: "Vielen Dank für Ihre Nachricht. Jemand aus unserem Team meldet sich in Kürze bei Ihnen.",
  it: "Grazie per il suo messaggio. Una persona del nostro team le risponderà a breve.",
  pt: "Obrigado pela sua mensagem. Uma pessoa da nossa equipa vai responder-lhe em breve.",
  sv: "Tack för ditt meddelande. Någon från vårt team återkommer till dig inom kort.",
};

/** The holding message when the customer wants to cancel or change a booking, for any reason (illness, a death in the family,
    a change of plans): it says sorry first and promises nothing about money. Only the English has been reviewed. */
export const CANCELLATION_HOLDING: Record<Language, string> = {
  en: "I'm sorry to hear that, and I understand. Someone from our team will contact you shortly to help with your booking.",
  ar: "يؤسفني سماع ذلك، وأتفهّم الأمر. سيتواصل معك أحد أفراد فريقنا قريبًا لمساعدتك في حجزك.",
  tr: "Bunu duyduğuma üzgünüm, anlıyorum. Ekibimizden biri rezervasyonunuzla ilgili size yardımcı olmak için kısa süre içinde sizinle iletişime geçecek.",
  ur: "یہ سن کر مجھے افسوس ہوا، اور میں سمجھتا ہوں۔ ہماری ٹیم کا کوئی رکن آپ کی بکنگ میں مدد کے لیے جلد آپ سے رابطہ کرے گا۔",
  fr: "Je suis désolé de l'apprendre, et je comprends. Un membre de notre équipe vous contactera très prochainement pour vous aider avec votre réservation.",
  es: "Lamento mucho oír eso, y lo entiendo. Una persona de nuestro equipo se pondrá en contacto con usted en breve para ayudarle con su reserva.",
  de: "Das tut mir leid, ich verstehe das. Jemand aus unserem Team meldet sich in Kürze bei Ihnen, um Ihnen bei Ihrer Buchung zu helfen.",
  it: "Mi dispiace molto, la capisco. Una persona del nostro team la contatterà a breve per aiutarla con la sua prenotazione.",
  pt: "Lamento muito saber disso e compreendo. Uma pessoa da nossa equipa vai contactá-lo em breve para o ajudar com a sua reserva.",
  sv: "Jag är ledsen att höra det, och jag förstår. Någon från vårt team kontaktar dig inom kort för att hjälpa dig med din bokning.",
};

/** The holding message for a complaint or a payment problem: it says sorry first. */
export const COMPLAINT_HOLDING: Record<Language, string> = {
  en: "I'm sorry about that. Someone from our team will look into it and get back to you shortly.",
  ar: "أعتذر عن ذلك. سيراجع أحد أفراد فريقنا الأمر ويعود إليك قريبًا.",
  tr: "Yaşadığınız durum için üzgünüm. Ekibimizden biri konuyu inceleyip kısa süre içinde size dönecek.",
  ur: "اس پر مجھے افسوس ہے۔ ہماری ٹیم کا کوئی رکن معاملہ دیکھ کر جلد آپ سے رابطہ کرے گا۔",
  fr: "Je suis désolé pour ce désagrément. Un membre de notre équipe va examiner la situation et vous répondra très prochainement.",
  es: "Lamento lo ocurrido. Una persona de nuestro equipo lo revisará y le responderá en breve.",
  de: "Das tut mir leid. Jemand aus unserem Team prüft das und meldet sich in Kürze bei Ihnen.",
  it: "Mi dispiace per l'accaduto. Una persona del nostro team verificherà e le risponderà a breve.",
  pt: "Lamento o sucedido. Uma pessoa da nossa equipa vai analisar a situação e responder-lhe em breve.",
  sv: "Jag är ledsen för det som hänt. Någon från vårt team tittar på det och återkommer till dig inom kort.",
};

/** The holding message for an emergency: it says sorry first and that someone will be in touch as soon as they can. */
export const EMERGENCY_HOLDING: Record<Language, string> = {
  en: "I'm very sorry to hear that. Someone from our team will contact you as soon as they can.",
  ar: "يؤسفني سماع ذلك كثيرًا. سيتواصل معك أحد أفراد فريقنا في أقرب وقت ممكن.",
  tr: "Bunu duyduğuma çok üzgünüm. Ekibimizden biri en kısa sürede sizinle iletişime geçecek.",
  ur: "یہ سن کر مجھے بہت افسوس ہوا۔ ہماری ٹیم کا کوئی رکن جلد از جلد آپ سے رابطہ کرے گا۔",
  fr: "Je suis vraiment désolé de l'apprendre. Un membre de notre équipe vous contactera dès que possible.",
  es: "Lamento mucho oír eso. Una persona de nuestro equipo se pondrá en contacto con usted lo antes posible.",
  de: "Das tut mir sehr leid. Jemand aus unserem Team meldet sich so schnell wie möglich bei Ihnen.",
  it: "Mi dispiace molto. Una persona del nostro team la contatterà il prima possibile.",
  pt: "Lamento muito saber disso. Uma pessoa da nossa equipa vai contactá-lo o mais depressa possível.",
  sv: "Jag är mycket ledsen att höra det. Någon från vårt team kontaktar dig så snart de kan.",
};

/** Added to the holding message when the chat is handed off only because the answer isn't in the knowledge base
    (not a complaint or a request for a person), so the customer's wait gives the team their dates and party size. */
export const HOLDING_FOLLOW_UPS: Record<Language, string> = {
  en: "In the meantime, which dates are you thinking of, and how many people will be travelling?",
  ar: "في هذه الأثناء، ما هي التواريخ التي تفكر فيها وكم عدد المسافرين؟",
  tr: "Bu arada, hangi tarihleri düşünüyorsunuz ve kaç kişi seyahat edecek?",
  ur: "اس دوران، آپ کون سی تاریخیں سوچ رہے ہیں اور کتنے لوگ سفر کریں گے؟",
  fr: "En attendant, quelles dates envisagez-vous et combien de personnes voyageront ?",
  es: "Mientras tanto, ¿en qué fechas está pensando y cuántas personas viajarán?",
  de: "Welche Reisedaten haben Sie in der Zwischenzeit im Sinn, und wie viele Personen reisen mit?",
  it: "Nel frattempo, a quali date sta pensando e quante persone viaggeranno?",
  pt: "Entretanto, em que datas está a pensar e quantas pessoas vão viajar?",
  sv: "Vilka datum har du i åtanke under tiden, och hur många är det som ska resa?",
};

export const SENSITIVE_DATA_REPLIES: Record<Language, string> = {
  en: "For your security, please don't send documents or card details here. Our team will collect anything needed securely.",
  ar: "لأمانك، يرجى عدم إرسال المستندات أو تفاصيل البطاقة هنا. سيقوم فريقنا بجمع أي شيء مطلوب بشكل آمن.",
  tr: "Güvenliğiniz için lütfen buraya belge veya kart bilgisi göndermeyin. Ekibimiz gerekenleri güvenli şekilde toplayacaktır.",
  ur: "آپ کی حفاظت کے لیے، براہ کرم دستاویزات یا کارڈ کی تفصیلات یہاں نہ بھیجیں۔ ہماری ٹیم محفوظ طریقے سے ضرورت کی چیزیں جمع کرے گی۔",
  fr: "Pour votre sécurité, merci de ne pas envoyer de documents ni de coordonnées bancaires ici. Notre équipe recueillera de manière sécurisée tout ce qui est nécessaire.",
  es: "Por su seguridad, no envíe aquí documentos ni datos de tarjetas. Nuestro equipo recogerá de forma segura todo lo necesario.",
  de: "Bitte senden Sie zu Ihrer Sicherheit keine Dokumente oder Kartendaten hierher. Unser Team erfasst alles Nötige auf sicherem Weg.",
  it: "Per la sua sicurezza, non invii qui documenti o dati della carta. Il nostro team raccoglierà in modo sicuro tutto il necessario.",
  pt: "Para sua segurança, não envie aqui documentos nem dados de cartões. A nossa equipa recolherá de forma segura tudo o que for necessário.",
  sv: "För din säkerhet, skicka inga dokument eller kortuppgifter här. Vårt team samlar in det som behövs på ett säkert sätt.",
};

export const VOICE_NOTE_REPLIES: Record<Language, string> = {
  en: "Thanks for your voice message. I can only read text messages, so a member of our team will listen to it and reply to you shortly.",
  ar: "شكرًا لرسالتك الصوتية. يمكنني قراءة الرسائل النصية فقط، لذا سيستمع أحد أفراد فريقنا إليها ويرد عليك قريبًا.",
  tr: "Sesli mesajınız için teşekkürler. Yalnızca yazılı mesajları okuyabiliyorum; ekibimizden biri dinleyip kısa süre içinde size dönecek.",
  ur: "آپ کے صوتی پیغام کا شکریہ۔ میں صرف تحریری پیغامات پڑھ سکتا ہوں، اس لیے ہماری ٹیم کا کوئی رکن اسے سن کر جلد آپ کو جواب دے گا۔",
  fr: "Merci pour votre message vocal. Je ne peux lire que les messages écrits ; un membre de notre équipe l'écoutera et vous répondra très prochainement.",
  es: "Gracias por su mensaje de voz. Solo puedo leer mensajes de texto, así que una persona de nuestro equipo lo escuchará y le responderá en breve.",
  de: "Vielen Dank für Ihre Sprachnachricht. Ich kann nur Textnachrichten lesen, daher hört sie jemand aus unserem Team an und antwortet Ihnen in Kürze.",
  it: "Grazie per il suo messaggio vocale. Posso leggere solo messaggi di testo, quindi una persona del nostro team lo ascolterà e le risponderà a breve.",
  pt: "Obrigado pela sua mensagem de voz. Só consigo ler mensagens de texto, por isso uma pessoa da nossa equipa vai ouvi-la e responder-lhe em breve.",
  sv: "Tack för ditt röstmeddelande. Jag kan bara läsa textmeddelanden, så någon från vårt team lyssnar på det och svarar dig inom kort.",
};

export const OPT_OUT_REPLIES: Record<Language, string> = {
  en: "You've been unsubscribed and won't receive further messages from this assistant. Send START if you change your mind.",
  ar: "تم إلغاء اشتراكك ولن تصلك رسائل أخرى من هذا المساعد. أرسل START إذا غيّرت رأيك.",
  tr: "Aboneliğiniz iptal edildi, bu asistandan artık mesaj almayacaksınız. Fikrinizi değiştirirseniz START yazın.",
  ur: "آپ کی رکنیت ختم کر دی گئی ہے اور آپ کو اس اسسٹنٹ کی طرف سے مزید پیغامات نہیں ملیں گے۔ اگر آپ کا ارادہ بدل جائے تو START بھیجیں۔",
  fr: "Vous êtes désabonné(e) et ne recevrez plus de messages de cet assistant. Envoyez START si vous changez d'avis.",
  es: "Se ha dado de baja y no recibirá más mensajes de este asistente. Envíe START si cambia de opinión.",
  de: "Sie wurden abgemeldet und erhalten keine weiteren Nachrichten von diesem Assistenten. Senden Sie START, falls Sie es sich anders überlegen.",
  it: "L'iscrizione è stata annullata e non riceverà altri messaggi da questo assistente. Invii START se cambia idea.",
  pt: "A sua subscrição foi cancelada e não receberá mais mensagens deste assistente. Envie START se mudar de ideias.",
  sv: "Du är nu avregistrerad och får inga fler meddelanden från den här assistenten. Skicka START om du ändrar dig.",
};

export const OPT_IN_REPLIES: Record<Language, string> = {
  en: "Welcome back. You'll receive replies from this assistant again. How can we help?",
  ar: "مرحبًا بعودتك. ستتلقى ردودًا من هذا المساعد مرة أخرى. كيف يمكننا مساعدتك؟",
  tr: "Tekrar hoş geldiniz. Bu asistandan yeniden yanıt alacaksınız. Size nasıl yardımcı olabiliriz?",
  ur: "خوش آمدید۔ آپ کو اس اسسٹنٹ کی طرف سے دوبارہ جوابات ملیں گے۔ ہم آپ کی کیا مدد کر سکتے ہیں؟",
  fr: "Bon retour parmi nous. Vous recevrez de nouveau les réponses de cet assistant. Comment pouvons-nous vous aider ?",
  es: "Bienvenido de nuevo. Volverá a recibir respuestas de este asistente. ¿En qué podemos ayudarle?",
  de: "Willkommen zurück. Sie erhalten wieder Antworten von diesem Assistenten. Wie können wir Ihnen helfen?",
  it: "Bentornato. Riceverà di nuovo le risposte di questo assistente. Come possiamo aiutarla?",
  pt: "Bem-vindo de volta. Voltará a receber respostas deste assistente. Como podemos ajudar?",
  sv: "Välkommen tillbaka. Du får nu svar från den här assistenten igen. Hur kan vi hjälpa dig?",
};

/** Turned down politely, in the customer's language, and the chat stays with the agent (Meta bans open-ended
    assistants on the platform, CLAUDE.md section 2, so this is a refusal, not a handoff). */
export const OFF_TOPIC_REPLIES: Record<Language, string> = {
  en: "I can only help with our Umrah and Hajj packages and your booking. Is there anything about your trip I can help with?",
  ar: "يمكنني المساعدة فقط في باقات العمرة والحج الخاصة بنا وحجزك. هل هناك شيء يخص رحلتك يمكنني مساعدتك به؟",
  tr: "Yalnızca Umre ve Hac paketlerimiz ve rezervasyonunuzla ilgili yardımcı olabilirim. Yolculuğunuzla ilgili yardımcı olabileceğim bir şey var mı?",
  ur: "میں صرف ہمارے عمرہ اور حج کے پیکجز اور آپ کی بکنگ میں مدد کر سکتا ہوں۔ کیا آپ کے سفر کے بارے میں کوئی ایسی بات ہے جس میں میں مدد کر سکوں؟",
  fr: "Je peux seulement vous aider pour nos forfaits Omra et Hajj et votre réservation. Y a-t-il quelque chose concernant votre voyage pour lequel je peux vous aider ?",
  es: "Solo puedo ayudarle con nuestros paquetes de Umrah y Hajj y con su reserva. ¿Puedo ayudarle con algo sobre su viaje?",
  de: "Ich kann nur bei unseren Umrah- und Hadsch-Paketen und Ihrer Buchung helfen. Kann ich Ihnen bei etwas zu Ihrer Reise helfen?",
  it: "Posso aiutarla solo con i nostri pacchetti Umrah e Hajj e con la sua prenotazione. C'è qualcosa sul suo viaggio con cui posso aiutarla?",
  pt: "Só posso ajudar com os nossos pacotes de Umrah e Hajj e com a sua reserva. Há algo sobre a sua viagem em que possa ajudar?",
  sv: "Jag kan bara hjälpa till med våra Umrah- och Hajjpaket och din bokning. Är det något om din resa jag kan hjälpa dig med?",
};

/** The same refusal for a general travel agency (WaAgency.vertical "travel"). The French wording has not been reviewed by a native speaker. */
export const TRAVEL_OFF_TOPIC_REPLIES: Record<Language, string> = {
  en: "I can only help with our travel packages and your booking. Is there anything about your trip I can help with?",
  ar: "يمكنني المساعدة فقط في باقات السفر الخاصة بنا وحجزك. هل هناك شيء يخص رحلتك يمكنني مساعدتك به؟",
  tr: "Yalnızca seyahat paketlerimiz ve rezervasyonunuzla ilgili yardımcı olabilirim. Yolculuğunuzla ilgili yardımcı olabileceğim bir şey var mı?",
  ur: "میں صرف ہمارے سفری پیکجز اور آپ کی بکنگ میں مدد کر سکتا ہوں۔ کیا آپ کے سفر کے بارے میں کوئی ایسی بات ہے جس میں میں مدد کر سکوں؟",
  fr: "Je peux seulement vous aider pour nos forfaits de voyage et votre réservation. Y a-t-il quelque chose concernant votre voyage pour lequel je peux vous aider ?",
  es: "Solo puedo ayudarle con nuestros paquetes de viaje y con su reserva. ¿Puedo ayudarle con algo sobre su viaje?",
  de: "Ich kann nur bei unseren Reisepaketen und Ihrer Buchung helfen. Kann ich Ihnen bei etwas zu Ihrer Reise helfen?",
  it: "Posso aiutarla solo con i nostri pacchetti di viaggio e con la sua prenotazione. C'è qualcosa sul suo viaggio con cui posso aiutarla?",
  pt: "Só posso ajudar com os nossos pacotes de viagem e com a sua reserva. Há algo sobre a sua viagem em que possa ajudar?",
  sv: "Jag kan bara hjälpa till med våra resepaket och din bokning. Är det något om din resa jag kan hjälpa dig med?",
};

/** "Are you a real person or a bot?" Never claims to be human (CLAUDE.md 3.1), and offers a person. */
export function identityReply(language: Language, agentName: string, agencyName: string): string {
  const text: Record<Language, string> = {
    en: `I'm ${agentName}, ${agencyName}'s virtual assistant. I can answer questions about our packages, and a member of our team can step in whenever you'd like.`,
    ar: `أنا ${agentName}، المساعد الافتراضي لـ ${agencyName}. يمكنني الإجابة عن أسئلتك حول باقاتنا، ويمكن لأحد أفراد فريقنا التدخل متى أردت.`,
    tr: `Ben ${agentName}, ${agencyName} sanal asistanıyım. Paketlerimizle ilgili sorularınızı yanıtlayabilirim; dilerseniz ekibimizden biri de devreye girebilir.`,
    ur: `میں ${agentName} ہوں، ${agencyName} کا ورچوئل اسسٹنٹ۔ میں ہمارے پیکجز کے بارے میں آپ کے سوالات کے جواب دے سکتا ہوں، اور آپ چاہیں تو ہماری ٹیم کا کوئی رکن بھی بات کر سکتا ہے۔`,
    fr: `Je suis ${agentName}, l'assistant virtuel de ${agencyName}. Je peux répondre à vos questions sur nos forfaits, et un membre de notre équipe peut prendre le relais dès que vous le souhaitez.`,
    es: `Soy ${agentName}, el asistente virtual de ${agencyName}. Puedo responder preguntas sobre nuestros paquetes, y una persona de nuestro equipo puede intervenir cuando quiera.`,
    de: `Ich bin ${agentName}, der virtuelle Assistent von ${agencyName}. Ich beantworte Fragen zu unseren Paketen, und jemand aus unserem Team übernimmt, wann immer Sie möchten.`,
    it: `Sono ${agentName}, l'assistente virtuale di ${agencyName}. Posso rispondere alle domande sui nostri pacchetti e una persona del nostro team può intervenire quando vuole.`,
    pt: `Sou ${agentName}, o assistente virtual da ${agencyName}. Posso responder a perguntas sobre os nossos pacotes, e uma pessoa da nossa equipa pode intervir quando quiser.`,
    sv: `Jag är ${agentName}, den virtuella assistenten hos ${agencyName}. Jag kan svara på frågor om våra paket, och någon från vårt team kan ta över när du vill.`,
  };
  return text[language];
}

/** What a customer handed to the team while it is closed is told about when it is back. Wording not reviewed by a native speaker (only the English has been). */
const TEAM_BACK: Record<Language, (day: string, time: string) => string> = {
  en: (day, time) => `Our team is back on ${day} at ${time}.`,
  ar: (day, time) => `سيعود فريقنا يوم ${day} في الساعة ${time}.`,
  tr: (day, time) => `Ekibimiz ${day} günü saat ${time} itibarıyla yeniden ulaşılabilir olacak.`,
  ur: (day, time) => `ہماری ٹیم ${day} کو ${time} بجے واپس آئے گی۔`,
  fr: (day, time) => `Notre équipe est de retour ${day} à ${time}.`,
  es: (day, time) => `Nuestro equipo vuelve el ${day} a las ${time}.`,
  de: (day, time) => `Unser Team ist am ${day} ab ${time} Uhr wieder da.`,
  it: (day, time) => `Il nostro team torna ${day} alle ${time}.`,
  pt: (day, time) => `A nossa equipa regressa ${day} às ${time}.`,
  sv: (day, time) => `Vårt team är tillbaka på ${day} kl. ${time}.`,
};

/** "Our team is back on Monday at 09:00." in the customer's language, or null when the team is open now or has no hours set. */
export function teamBackLine(language: Language, businessHours: unknown, timezone: string, now = new Date()): string | null {
  const next = nextOpening(businessHours, timezone, now);
  if (!next) return null;
  const day = new Intl.DateTimeFormat(language === "en" ? "en-GB" : language, { weekday: "long", timeZone: timezone }).format(next.at);
  return TEAM_BACK[language](day, next.time);
}
