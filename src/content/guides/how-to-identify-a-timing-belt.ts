import type { Guide } from "./types";

const guide: Guide = {
  slug: "how-to-identify-a-timing-belt",
  published: "2026-12-27",
  updated: "2026-12-27",
  tag: "BELTS",
  en: {
    title: "How to identify a sewing machine timing belt (490-5M, XL)",
    description:
      "What a timing belt code such as 490-5M means — pitch, length, number of teeth — how to measure an old belt with no marking, and what to send for a quote.",
    blocks: [
      {
        t: "p",
        text: "A timing belt is identified by four things: the **tooth pitch**, the **length** (or the number of teeth), the **width** and the **tooth shape**. The code printed on the belt usually gives the first two. This guide shows how to read that code, and how to work the size out when the print has worn off.",
      },
      { t: "h2", id: "code", text: "What 490-5M means" },
      {
        t: "ul",
        items: [
          "**`5M` is the pitch**: 5 mm from the centre of one tooth to the centre of the next.",
          "**`490` is the length** in millimetres, measured around the belt along its pitch line.",
          "**Length ÷ pitch = number of teeth**: 490 ÷ 5 = 98 teeth.",
          "**The width is separate.** `490-5M` alone does not say how wide the belt is. If a third number follows the code, it is usually the width — but measure to be sure.",
        ],
      },
      {
        t: "table",
        head: ["Code", "Pitch", "Length", "Teeth"],
        rows: [
          ["`339-3M`", "3 mm", "339 mm", "113"],
          ["`384-3M`", "3 mm", "384 mm", "128"],
          ["`570-3M`", "3 mm", "570 mm", "190"],
          ["`490-5M`", "5 mm", "490 mm", "98"],
          ["`550-5M`", "5 mm", "550 mm", "110"],
          ["`575-5M`", "5 mm", "575 mm", "115"],
        ],
        caption: "The number of teeth is always a whole number. If your sum gives a fraction, the length or the pitch has been misread.",
      },
      { t: "h2", id: "inch", text: "Inch belts: the XL code" },
      {
        t: "p",
        text: "XL belts are measured in inches, with a pitch of 1/5 inch (5.08 mm). The number before `XL` is the pitch length in tenths of an inch, and the number after it is the width in hundredths of an inch. So `110XL037` is 11.0 inches long, has 55 teeth (11.0 ÷ 0.2) and is 3/8 inch — about 9.5 mm — wide.",
      },
      {
        t: "p",
        text: "XL and 5M look close because 5.08 mm and 5 mm are almost the same, but they are different belts and do not replace each other. XL teeth are trapezoidal (flat-topped, with straight sides); 5M teeth are rounded.",
      },
      { t: "h2", id: "measure", text: "No marking? Count and measure" },
      {
        t: "ol",
        items: [
          "Switch the machine off at the mains before you touch the belt.",
          "Mark one tooth with chalk or a marker and count every tooth until you are back at the mark. Count twice.",
          "Lay the belt flat and measure from the centre of one tooth to the centre of the 21st tooth — that is 20 pitches. Divide by 20 to get the pitch. About 60 mm means 3M, 100 mm means a 5 mm pitch, and 101.6 mm means XL.",
          "Multiply teeth × pitch to get the length: 98 teeth × 5 mm = 490 mm.",
          "Measure the width across the belt, in millimetres.",
          "Look at the tooth from the side: rounded or trapezoidal. A close-up photo from the side is the best record.",
        ],
      },
      {
        t: "p",
        text: "Trust the tooth count more than a tape measure. A tape around the outside of the belt reads a little longer than the pitch length, because the pitch line runs inside the belt.",
      },
      { t: "h2", id: "mistakes", text: "Easy mistakes" },
      {
        t: "ul",
        items: [
          "**Same pitch, different tooth.** More than one tooth shape is made with a 5 mm pitch — S5M and T5 belts, for example. Copy the whole code from the belt, letters included, and keep to the shape your pulleys use.",
          "**One tooth more or less.** A belt with a different tooth count is a different length; it is not a near match.",
          "**Leaving out the width.** Two belts can both be `490-5M` and still differ in width.",
          "**Timing belt or V-belt?** A belt with no teeth across it is not a timing belt; its code is read differently.",
        ],
      },
      { t: "h2", id: "order", text: "What to send us" },
      {
        t: "ul",
        items: [
          "The full code from the belt — or the tooth count, pitch and width.",
          "The machine brand and model from its plate, and where the belt sits.",
          "A photo of the printed side and one of the teeth from the side.",
          "The quantity.",
        ],
      },
      {
        t: "p",
        text: "See the [timing belts in our catalogue](/categories/timing-belt), or send these details with a [quote request](/rfq). If the belt has a maker's part number, our [part number guide](/guides/how-to-read-a-sewing-machine-part-number) shows how to use it.",
      },
      {
        t: "note",
        text: "On many machines this belt keeps moving parts in step with each other. Have a mechanic fit it and check the machine's timing against the manual before it goes back into production.",
      },
    ],
  },
  bn: {
    title: "সেলাই মেশিনের টাইমিং বেল্ট চেনার উপায় (490-5M, XL)",
    description:
      "490-5M-এর মতো টাইমিং বেল্টের কোডে পিচ, দৈর্ঘ্য ও দাঁতের সংখ্যা কীভাবে বুঝবেন, লেখা মুছে গেলে পুরোনো বেল্ট কীভাবে মাপবেন, আর কোটেশনের জন্য কী পাঠাবেন।",
    blocks: [
      {
        t: "p",
        text: "টাইমিং বেল্ট চেনা যায় চারটি তথ্যে: **দাঁতের পিচ**, **দৈর্ঘ্য** (বা দাঁতের সংখ্যা), **চওড়া** এবং **দাঁতের আকৃতি**। বেল্টের গায়ে ছাপা কোডে সাধারণত প্রথম দুটি থাকে। কোডটি কীভাবে পড়বেন, আর লেখা মুছে গেলে মাপ কীভাবে বের করবেন — এই গাইডে সেটাই দেখানো হলো।",
      },
      { t: "h2", id: "code", text: "490-5M মানে কী" },
      {
        t: "ul",
        items: [
          "**`5M` হলো পিচ**: এক দাঁতের মাঝখান থেকে পরের দাঁতের মাঝখান পর্যন্ত ৫ মিমি।",
          "**`490` হলো দৈর্ঘ্য**, মিলিমিটারে — বেল্টের পিচ লাইন ধরে পুরো এক পাক।",
          "**দৈর্ঘ্য ÷ পিচ = দাঁতের সংখ্যা**: ৪৯০ ÷ ৫ = ৯৮ দাঁত।",
          "**চওড়া আলাদা মাপ।** শুধু `490-5M` লেখা থাকলে বেল্ট কতটা চওড়া তা বোঝা যায় না। কোডের পরে তৃতীয় কোনো সংখ্যা থাকলে সেটি সাধারণত চওড়ার মাপ — তবু মেপে নিশ্চিত হোন।",
        ],
      },
      {
        t: "table",
        head: ["কোড", "পিচ", "দৈর্ঘ্য", "দাঁত"],
        rows: [
          ["`339-3M`", "৩ মিমি", "৩৩৯ মিমি", "১১৩"],
          ["`384-3M`", "৩ মিমি", "৩৮৪ মিমি", "১২৮"],
          ["`570-3M`", "৩ মিমি", "৫৭০ মিমি", "১৯০"],
          ["`490-5M`", "৫ মিমি", "৪৯০ মিমি", "৯৮"],
          ["`550-5M`", "৫ মিমি", "৫৫০ মিমি", "১১০"],
          ["`575-5M`", "৫ মিমি", "৫৭৫ মিমি", "১১৫"],
        ],
        caption: "দাঁতের সংখ্যা সব সময় পূর্ণ সংখ্যা হয়। হিসাবে ভগ্নাংশ এলে বুঝবেন দৈর্ঘ্য বা পিচ পড়তে ভুল হয়েছে।",
      },
      { t: "h2", id: "inch", text: "ইঞ্চি মাপের বেল্ট: XL কোড" },
      {
        t: "p",
        text: "XL বেল্টের মাপ ইঞ্চিতে, পিচ ১/৫ ইঞ্চি (৫.০৮ মিমি)। `XL`-এর আগের সংখ্যাটি পিচ দৈর্ঘ্য, এক ইঞ্চির দশ ভাগের হিসাবে; পরের সংখ্যাটি চওড়া, এক ইঞ্চির একশ ভাগের হিসাবে। তাই `110XL037` মানে ১১.০ ইঞ্চি লম্বা, ৫৫ দাঁত (১১.০ ÷ ০.২) এবং ৩/৮ ইঞ্চি — প্রায় ৯.৫ মিমি — চওড়া।",
      },
      {
        t: "p",
        text: "৫.০৮ মিমি আর ৫ মিমি প্রায় সমান বলে XL ও 5M দেখতে কাছাকাছি লাগে, কিন্তু দুটি আলাদা বেল্ট — একটির জায়গায় অন্যটি চলে না। XL-এর দাঁত ট্র্যাপিজয়েড আকৃতির (মাথা সমান, পাশ সোজা); 5M-এর দাঁত গোলাকার।",
      },
      { t: "h2", id: "measure", text: "লেখা নেই? গুনে ও মেপে নিন" },
      {
        t: "ol",
        items: [
          "বেল্টে হাত দেওয়ার আগে মেশিনের মেইন সুইচ বন্ধ করুন।",
          "চক বা মার্কার দিয়ে একটি দাঁতে দাগ দিন, তারপর দাগে ফিরে আসা পর্যন্ত সব দাঁত গুনুন। দুবার গুনুন।",
          "বেল্ট সমান করে রেখে একটি দাঁতের মাঝখান থেকে ২১তম দাঁতের মাঝখান পর্যন্ত মাপুন — এতে ২০টি পিচ হয়। ২০ দিয়ে ভাগ করলে পিচ পাবেন। প্রায় ৬০ মিমি হলে 3M, ১০০ মিমি হলে ৫ মিমি পিচ, আর ১০১.৬ মিমি হলে XL।",
          "দাঁতের সংখ্যা × পিচ = দৈর্ঘ্য: ৯৮ দাঁত × ৫ মিমি = ৪৯০ মিমি।",
          "বেল্টের চওড়া মিলিমিটারে মাপুন।",
          "পাশ থেকে দাঁতের আকৃতি দেখুন: গোলাকার, না ট্র্যাপিজয়েড। পাশ থেকে তোলা একটি কাছের ছবি রাখলে সবচেয়ে ভালো।",
        ],
      },
      {
        t: "p",
        text: "ফিতার মাপের চেয়ে দাঁতের গণনার ওপর বেশি ভরসা করুন। পিচ লাইন বেল্টের ভেতর দিয়ে যায়, তাই বাইরের দিকে ফিতা ঘুরিয়ে মাপলে পিচ দৈর্ঘ্যের চেয়ে একটু বেশি আসে।",
      },
      { t: "h2", id: "mistakes", text: "যেসব ভুল সহজে হয়" },
      {
        t: "ul",
        items: [
          "**পিচ এক, দাঁত আলাদা।** ৫ মিমি পিচে একাধিক আকৃতির দাঁত তৈরি হয় — যেমন S5M ও T5 বেল্ট। বেল্টের পুরো কোড অক্ষরসহ লিখুন, এবং আপনার পুলিতে যে আকৃতি চলে সেটিই নিন।",
          "**এক দাঁত কম বা বেশি।** দাঁতের সংখ্যা আলাদা মানে দৈর্ঘ্যও আলাদা; “কাছাকাছি” বলে চালানো যায় না।",
          "**চওড়া না জানানো।** দুটি বেল্টই `490-5M` হতে পারে, অথচ চওড়া আলাদা।",
          "**টাইমিং বেল্ট, না ভি-বেল্ট?** আড়াআড়ি দাঁত না থাকলে সেটি টাইমিং বেল্ট নয়; তার কোড পড়ার নিয়মও আলাদা।",
        ],
      },
      { t: "h2", id: "order", text: "আমাদের যা পাঠাবেন" },
      {
        t: "ul",
        items: [
          "বেল্টের গায়ের পুরো কোড — অথবা দাঁতের সংখ্যা, পিচ ও চওড়া।",
          "মেশিনের প্লেট থেকে ব্র্যান্ড ও মডেল, আর বেল্টটি কোথায় বসে।",
          "লেখার দিকের একটি ছবি এবং পাশ থেকে দাঁতের একটি ছবি।",
          "কতগুলো লাগবে।",
        ],
      },
      {
        t: "p",
        text: "আমাদের [ক্যাটালগের টাইমিং বেল্ট](/categories/timing-belt) দেখুন, অথবা এই তথ্যগুলো দিয়ে [কোটেশন অনুরোধ](/rfq) পাঠান। বেল্টে নির্মাতার পার্ট নম্বর থাকলে তা কীভাবে কাজে লাগাবেন, দেখুন [পার্ট নম্বরের গাইডে](/guides/how-to-read-a-sewing-machine-part-number)।",
      },
      {
        t: "note",
        text: "অনেক মেশিনে এই বেল্টই চলমান অংশগুলোকে একে অপরের সঙ্গে তাল মিলিয়ে চালায়। তাই মেকানিক দিয়ে বেল্ট লাগান এবং উৎপাদনে ফেরার আগে ম্যানুয়াল অনুযায়ী মেশিনের টাইমিং দেখে নিন।",
      },
    ],
  },
};

export default guide;
