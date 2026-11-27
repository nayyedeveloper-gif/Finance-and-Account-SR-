/** Option A address list: Yangon townships + major Myanmar cities. Values are Burmese to match Excel stock data. */

export type MyanmarLocation = {
  value: string;
  label: string;
  group: "yangon" | "city";
};

export const YANGON_TOWNSHIPS: MyanmarLocation[] = [
  { value: "အလုံ", label: "အလုံ (Ahlone)", group: "yangon" },
  { value: "ဗဟန်း", label: "ဗဟန်း (Bahan)", group: "yangon" },
  { value: "ဗိုလ်တထောင်", label: "ဗိုလ်တထောင် (Botataung)", group: "yangon" },
  { value: "ကိုကိုးကျွန်း", label: "ကိုကိုးကျွန်း (Cocokyun)", group: "yangon" },
  { value: "ဒဂုံ", label: "ဒဂုံ (Dagon)", group: "yangon" },
  { value: "ဒဂုံဆိပ်ကမ်း", label: "ဒဂုံဆိပ်ကမ်း (Dagon Seikkan)", group: "yangon" },
  { value: "ဒလ", label: "ဒလ (Dala)", group: "yangon" },
  { value: "ဒေါပုံ", label: "ဒေါပုံ (Dawbon)", group: "yangon" },
  { value: "ဒဂုံမြို့သစ် (အရှေ့)", label: "ဒဂုံမြို့သစ် အရှေ့ (East Dagon)", group: "yangon" },
  { value: "လှိုင်", label: "လှိုင် (Hlaing)", group: "yangon" },
  { value: "လှိုင်သာယာ", label: "လှိုင်သာယာ (Hlaingtharya)", group: "yangon" },
  { value: "လှည်းကူး", label: "လှည်းကူး (Hlegu)", group: "yangon" },
  { value: "မှော်ဘီ", label: "မှော်ဘီ (Hmawbi)", group: "yangon" },
  { value: "ထန်းတပင်", label: "ထန်းတပင် (Htantabin)", group: "yangon" },
  { value: "အင်းစိန်", label: "အင်းစိန် (Insein)", group: "yangon" },
  { value: "ကမာရွတ်", label: "ကမာရွတ် (Kamayut)", group: "yangon" },
  { value: "ကော့မှူး", label: "ကော့မှူး (Kawhmu)", group: "yangon" },
  { value: "ခရမ်း", label: "ခရမ်း (Kayan)", group: "yangon" },
  { value: "ကွမ်းခြံကုန်း", label: "ကွမ်းခြံကုန်း (Kungyangon)", group: "yangon" },
  { value: "ကျောက်တံတား", label: "ကျောက်တံတား (Kyauktada)", group: "yangon" },
  { value: "ကျောက်တန်း", label: "ကျောက်တန်း (Kyauktan)", group: "yangon" },
  { value: "ကြည့်မြင်တိုင်", label: "ကြည့်မြင်တိုင် (Kyimyindaing)", group: "yangon" },
  { value: "လမ်းမတော်", label: "လမ်းမတော် (Lanmadaw)", group: "yangon" },
  { value: "လသာ", label: "လသာ (Latha)", group: "yangon" },
  { value: "မရမ်းကုန်း", label: "မရမ်းကုန်း (Mayangone)", group: "yangon" },
  { value: "မင်္ဂလာဒုံ", label: "မင်္ဂလာဒုံ (Mingaladon)", group: "yangon" },
  { value: "မင်္ဂလာတောင်ညွန့်", label: "မင်္ဂလာတောင်ညွန့် (Mingalar Taung Nyunt)", group: "yangon" },
  { value: "ဒဂုံမြို့သစ် (မြောက်)", label: "ဒဂုံမြို့သစ် မြောက် (North Dagon)", group: "yangon" },
  { value: "မြောက်ဥက္ကလာပ", label: "မြောက်ဥက္ကလာပ (North Okkalapa)", group: "yangon" },
  { value: "ပန်းဘဲတန်း", label: "ပန်းဘဲတန်း (Pabedan)", group: "yangon" },
  { value: "ပုဇွန်တောင်", label: "ပုဇွန်တောင် (Pazundaung)", group: "yangon" },
  { value: "စမ်းချောင်း", label: "စမ်းချောင်း (Sanchaung)", group: "yangon" },
  { value: "ဆိပ်ကြီးခနောင်တို", label: "ဆိပ်ကြီးခနောင်တို (Seikkyi Kanaungto)", group: "yangon" },
  { value: "ရွှေပြည်သာ", label: "ရွှေပြည်သာ (Shwepyitha)", group: "yangon" },
  { value: "ဒဂုံမြို့သစ် (တောင်)", label: "ဒဂုံမြို့သစ် တောင် (South Dagon)", group: "yangon" },
  { value: "တောင်ဥက္ကလာပ", label: "တောင်ဥက္ကလာပ (South Okkalapa)", group: "yangon" },
  { value: "တိုက်ကြီး", label: "တိုက်ကြီး (Taikkyi)", group: "yangon" },
  { value: "တမွေ", label: "တမွေ (Tamwe)", group: "yangon" },
  { value: "သာကေတ", label: "သာကေတ (Thaketa)", group: "yangon" },
  { value: "သန်လျင်", label: "သန်လျင် (Thanlyin)", group: "yangon" },
  { value: "သင်္ဃန်းကျွန်", label: "သင်္ဃန်းကျွန် (Thingangyun)", group: "yangon" },
  { value: "သုံးခွ", label: "သုံးခွ (Thongwa)", group: "yangon" },
  { value: "တွံတေး", label: "တွံတေး (Twante)", group: "yangon" },
  { value: "ရန်ကင်း", label: "ရန်ကင်း (Yankin)", group: "yangon" },
];

export const MYANMAR_CITIES: MyanmarLocation[] = [
  { value: "နေပြည်တော်", label: "နေပြည်တော် (Naypyidaw)", group: "city" },
  { value: "မန္တလေး", label: "မန္တလေး (Mandalay)", group: "city" },
  { value: "မော်လမြိုင်", label: "မော်လမြိုင် (Mawlamyine)", group: "city" },
  { value: "ပဲခူး", label: "ပဲခူး (Bago)", group: "city" },
  { value: "ပုသိမ်", label: "ပုသိမ် (Pathein)", group: "city" },
  { value: "တောင်ကြီး", label: "တောင်ကြီး (Taunggyi)", group: "city" },
  { value: "မုံရွာ", label: "မုံရွာ (Monywa)", group: "city" },
  { value: "မြစ်ကြီးနား", label: "မြစ်ကြီးနား (Myitkyina)", group: "city" },
  { value: "စစ်တွေ", label: "စစ်တွေ (Sittwe)", group: "city" },
  { value: "မကွေး", label: "မကွေး (Magway)", group: "city" },
  { value: "ပြည်", label: "ပြည် (Pyay)", group: "city" },
  { value: "မိတ္ထီလာ", label: "မိတ္ထီလာ (Meiktila)", group: "city" },
  { value: "ပခုက္ကူ", label: "ပခုက္ကူ (Pakokku)", group: "city" },
  { value: "လားရှိုး", label: "လားရှိုး (Lashio)", group: "city" },
  { value: "ဘားအံ", label: "ဘားအံ (Hpa-an)", group: "city" },
  { value: "ထားဝယ်", label: "ထားဝယ် (Dawei)", group: "city" },
  { value: "မြိတ်", label: "မြိတ် (Myeik)", group: "city" },
  { value: "စစ်ကိုင်း", label: "စစ်ကိုင်း (Sagaing)", group: "city" },
  { value: "ကလေး", label: "ကလေး (Kalay)", group: "city" },
  { value: "ဗန်းမော်", label: "ဗန်းမော် (Bhamo)", group: "city" },
  { value: "လွိုင်ကော်", label: "လွိုင်ကော် (Loikaw)", group: "city" },
  { value: "ဟားခါး", label: "ဟားခါး (Hakha)", group: "city" },
  { value: "မြဝတီ", label: "မြဝတီ (Myawaddy)", group: "city" },
  { value: "ကျိုင်းတုံ", label: "ကျိုင်းတုံ (Kengtung)", group: "city" },
];

export const ALL_MYANMAR_LOCATIONS: MyanmarLocation[] = [
  ...YANGON_TOWNSHIPS,
  ...MYANMAR_CITIES,
];

const LOCATION_VALUES = new Set(ALL_MYANMAR_LOCATIONS.map((l) => l.value));

/** Split stored address into township/city + optional detail. */
export function parseAddress(address: string | null | undefined): {
  location: string;
  detail: string;
} {
  const raw = (address ?? "").trim();
  if (!raw) return { location: "", detail: "" };

  if (LOCATION_VALUES.has(raw)) {
    return { location: raw, detail: "" };
  }

  for (const sep of ["၊", ",", " - ", " – "]) {
    const idx = raw.indexOf(sep);
    if (idx === -1) continue;
    const left = raw.slice(0, idx).trim();
    const right = raw.slice(idx + sep.length).trim();
    if (LOCATION_VALUES.has(left)) {
      return { location: left, detail: right };
    }
  }

  // Exact/prefix match against known locations (longest first).
  const sorted = [...LOCATION_VALUES].sort((a, b) => b.length - a.length);
  for (const value of sorted) {
    if (raw === value) return { location: value, detail: "" };
    if (raw.startsWith(value)) {
      const rest = raw.slice(value.length).replace(/^[\s၊,–-]+/, "").trim();
      return { location: value, detail: rest };
    }
  }

  // Legacy free-text value not in list — keep selectable via custom option.
  return { location: raw, detail: "" };
}

export function composeAddress(location: string, detail: string): string | null {
  const loc = location.trim();
  const det = detail.trim();
  if (!loc && !det) return null;
  if (!loc) return det;
  if (!det) return loc;
  return `${loc}၊ ${det}`;
}
