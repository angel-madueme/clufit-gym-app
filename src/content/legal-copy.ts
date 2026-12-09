export type LegalBlock =
  | { readonly type: "paragraph"; readonly text: string }
  | { readonly type: "list"; readonly items: readonly string[] };

export interface LegalDocument {
  readonly title: string;
  readonly updated: string;
  readonly sections: readonly {
    readonly heading: string;
    readonly blocks: readonly LegalBlock[];
  }[];
}

export const legalCopy = {
  privacy: {
    title: "Privacy Policy",
    updated: "Last updated: December 2026",
    sections: [
      {
        heading: "1. Who is responsible for your data",
        blocks: [{ type: "paragraph", text: "Clufit is a web app your gym gives you. Your gym decides what personal data is kept and why. That makes your gym the data controller under the Nigeria Data Protection Act 2023. The team that built and runs Clufit is a data processor. It handles your data only on your gym's instructions." }],
      },
      {
        heading: "2. What is kept about you",
        blocks: [
          { type: "list", items: [
            "Your name, member number and phone number.",
            "Your membership plan, expiry date and cancellation date.",
            "Your attendance: the days you checked in, and whether you checked in on your phone or the desk recorded it.",
            "Your payments and balance: amounts, dates, references and receipts.",
            "The questions you type into Clufit, and the answers it shows you.",
            "Your PIN. It is stored only as a scrambled code that nobody can read back.",
            "Your session: a device ID that recognises your phone, the last time you opened Clufit, and the time you accepted this policy.",
            "A record each time private data is read, so your gym can check that nobody saw records that were not theirs.",
          ] },
          { type: "paragraph", text: "Clufit never stores your card details. You pay on Flutterwave's own page." },
        ],
      },
      {
        heading: "3. Why your data is used",
        blocks: [
          { type: "paragraph", text: "Your data is used to give you the service: answers from your gym's information, your own records, check in and renewals. Under the NDPA this rests on:" },
          { type: "list", items: [
            "Your membership with the gym, which Clufit helps to run.",
            "Your consent, which you give when you accept this policy at activation.",
            "Legal duties, such as keeping payment records.",
            "Legitimate interests, such as keeping your account secure and fixing errors, where these do not override your rights.",
          ] },
          { type: "paragraph", text: "Your data is not sold and is not used for advertising." },
        ],
      },
      {
        heading: "4. Who sees your data",
        blocks: [{ type: "list", items: [
          "You see your own records. Clufit checks every record against your member ID before it shows it.",
          "Your gym's front desk staff and owner see the member records they need to run the gym, such as the member list, check-ins and payments.",
          "Flutterwave receives the payment amount, a payment reference and an email address Clufit generates from your member number. It does not receive your real email address, because Clufit does not keep one.",
          "Google receives your typed questions. Section 5 explains how.",
          "Hosting and database providers store the data on Clufit's behalf.",
          "WhatsApp opens when you tap the button to ask the desk. The message holds your question, your member number and your name. Nothing is sent until you press send. WhatsApp's own privacy terms then apply.",
        ] }],
      },
      {
        heading: "5. Your questions and Google's AI service",
        blocks: [
          { type: "paragraph", text: "When you type a question, the question text is sent to Google's Gemini service. Gemini uses it to understand the question and to phrase an answer from your gym's approved information. Nothing else is sent. Your name, member number, phone number, attendance, payments and balance never leave Clufit for this purpose." },
          { type: "paragraph", text: "Please do not type personal details into a question." },
          { type: "paragraph", text: "Google's servers are outside Nigeria. The NDPA allows a transfer abroad when the receiving service gives adequate protection. Clufit uses Google's paid Gemini service. As published by Google at the date above, content sent to paid services is not used to improve Google's products. Google may keep logs for a limited time to detect misuse and meet its legal duties." },
        ],
      },
      {
        heading: "6. How long your data is kept",
        blocks: [{ type: "list", items: [
          "Question and answer text: 180 days. After that the text is deleted and only a basic record remains.",
          "Attendance records and access records: 24 months.",
          "Payment records and receipts: 7 years.",
          "Your member record: while you are a member, and for 24 months after you cancel.",
        ] }],
      },
      {
        heading: "7. Your rights",
        blocks: [
          { type: "paragraph", text: "Under the NDPA you have the right to:" },
          { type: "list", items: [
            "Know how your data is used.",
            "Ask for a copy of your data.",
            "Ask for wrong data to be corrected.",
            "Ask for your data to be deleted. Records the law requires your gym to keep, such as payment records, stay for the period above.",
            "Ask your gym to limit how your data is used, or object to it.",
            "Withdraw your consent at any time. This may mean you can no longer use Clufit.",
            "Ask for your data in a form you can move to another service.",
            "Complain to the Nigeria Data Protection Commission (NDPC) at ndpc.gov.ng.",
          ] },
          { type: "paragraph", text: "To use any of these rights, ask at your gym's front desk. The desk checks your gym card or photo ID first, so nobody can ask for your data in your name." },
        ],
      },
      {
        heading: "8. How your data is protected",
        blocks: [{ type: "paragraph", text: "Your PIN is stored as a scrambled code. Only one phone at a time can use your account. Getting a new phone linked needs a new code from the desk. Clufit checks that every record it returns belongs to you. If a data breach puts your rights at risk, your gym will tell the NDPC within 72 hours and will tell you where the law requires it." }],
      },
      {
        heading: "9. Children",
        blocks: [{ type: "paragraph", text: "Clufit is for gym members aged 18 and over. If your gym has a member under 18, a parent or guardian must agree to this policy for them." }],
      },
      {
        heading: "10. Changes to this policy",
        blocks: [{ type: "paragraph", text: "When this policy changes, the date at the top changes. For a change that affects how your data is used, Clufit asks you to accept the new version." }],
      },
      {
        heading: "11. Contact",
        blocks: [{ type: "paragraph", text: "Ask at your gym's front desk. The desk takes your request and passes it to the gym's management." }],
      },
    ],
  },
  terms: {
    title: "Terms of Service",
    updated: "Last updated: December 2026",
    sections: [
      {
        heading: "1. About these terms",
        blocks: [{ type: "paragraph", text: "Clufit is a web app your gym gives to its members. These terms are between you and your gym. They cover your use of Clufit. Your membership with the gym is covered by the gym's own membership terms. By activating Clufit, you agree to these terms and to the Privacy Policy." }],
      },
      {
        heading: "2. Getting access",
        blocks: [{ type: "list", items: [
          "The desk gives you an activation code in person after checking your gym card or photo ID. The code is for you only.",
          "You accept the Privacy Policy and set a four digit PIN.",
          "Keep your PIN private. Gym staff will never ask for it. Anything done with your PIN counts as done by you.",
          "Only one phone can use your account at a time. Activating on a new phone signs out the old one.",
          "If you lose your session, ask the desk for a fresh code. Codes are never sent by message.",
          "Your session lasts 90 days. After 7 days without use, Clufit asks for your PIN.",
        ] }],
      },
      {
        heading: "3. What Clufit does",
        blocks: [
          { type: "paragraph", text: "Clufit answers questions from information your gym has approved. Each answer shows its source and the date it was last confirmed. When Clufit has no answer, it says so and offers to connect you with a named desk officer on WhatsApp." },
          { type: "paragraph", text: "Answers are information from your gym. They are not medical, fitness or legal advice. Information can change, so check the date shown, and ask the desk if it matters." },
        ],
      },
      {
        heading: "4. Your records",
        blocks: [{ type: "paragraph", text: "Clufit shows your attendance, balance and membership status. These come from your gym's records. If something looks wrong, tell the desk. The desk can correct a record, and a corrected record replaces the old one." }],
      },
      {
        heading: "5. Check in",
        blocks: [{ type: "paragraph", text: "Check in with the daily code shown at your gym. Check in only for yourself, and only when you are at the gym. The gym may review unusual check in patterns and may remove a check in that was not genuine." }],
      },
      {
        heading: "6. Payments",
        blocks: [{ type: "list", items: [
          "You can pay for a renewal or arrears in naira from Clufit. Payment happens on Flutterwave's page, and Flutterwave's terms apply to it.",
          "Clufit does not hold your money or store your card details. Funds go from Flutterwave to your gym.",
          "A confirmed payment extends your membership straight away. A payment can take a short time to confirm. Do not pay twice. If your payment is not confirmed, ask the desk and show your payment reference.",
          "Prices, refunds and cancellations follow your gym's own policy. Your gym handles them.",
        ] }],
      },
      {
        heading: "7. Using Clufit properly",
        blocks: [{ type: "paragraph", text: "Do not try to see anyone else's records. Do not share your account. Do not use automated tools, test the app's security, or overload it. Do not enter harmful or unlawful content in a question. Your gym may suspend your access to Clufit if you break these rules." }],
      },
      {
        heading: "8. Availability",
        blocks: [{ type: "paragraph", text: "Clufit is run with reasonable care, but it may sometimes be unavailable. When your phone is offline, Clufit may show the last status it saved. That status may be out of date. The desk can always confirm your membership." }],
      },
      {
        heading: "9. Responsibility",
        blocks: [{ type: "paragraph", text: "To the extent Nigerian law allows, your gym and the team behind Clufit are not responsible for indirect losses, or for losses caused by out of date information that was clearly dated on screen. Nothing in these terms limits any right you have under Nigerian consumer protection law, or any liability that the law does not allow to be limited." }],
      },
      {
        heading: "10. Ending your use",
        blocks: [{ type: "paragraph", text: "You can stop using Clufit at any time. Your gym can end or suspend your access if you break these terms, or when your membership ends. How your data is handled after that is set out in the Privacy Policy." }],
      },
      {
        heading: "11. Changes",
        blocks: [{ type: "paragraph", text: "These terms can change. The date at the top shows the latest version. If a change matters to you, Clufit asks you to accept the new terms before you carry on." }],
      },
      {
        heading: "12. Governing law",
        blocks: [{ type: "paragraph", text: "These terms are governed by the laws of the Federal Republic of Nigeria. Nigerian courts have jurisdiction over any dispute about them." }],
      },
      {
        heading: "13. Contact",
        blocks: [{ type: "paragraph", text: "Ask at your gym's front desk." }],
      },
    ],
  },
} as const satisfies Record<"privacy" | "terms", LegalDocument>;
