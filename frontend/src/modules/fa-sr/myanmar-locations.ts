/** Option B address: Region → Township → City cascade + Detail (all optional). */

export type NamedPlace = {
  value: string;
  label: string;
};

export type MyanmarTownship = NamedPlace & {
  cities: NamedPlace[];
};

export type MyanmarRegion = NamedPlace & {
  townships: MyanmarTownship[];
};

function city(value: string, en: string): NamedPlace {
  return { value, label: `${value} (${en})` };
}

/** Township with its local cities (at least the township seat). */
function township(value: string, en: string, extraCities: NamedPlace[] = []): MyanmarTownship {
  const seat = city(value, en);
  const cities = [seat];
  for (const c of extraCities) {
    if (!cities.some((x) => x.value === c.value)) cities.push(c);
  }
  return { value, label: seat.label, cities };
}

const YANGON_CITY = city("ရန်ကုန်", "Yangon");
const MANDALAY_CITY = city("မန္တလေး", "Mandalay");
const NAYPYIDAW_CITY = city("နေပြည်တော်", "Naypyidaw");

export const MYANMAR_REGIONS: MyanmarRegion[] = [
  {
    value: "ကချင်ပြည်နယ်",
    label: "ကချင်ပြည်နယ် (Kachin)",
    townships: [
      township("မြစ်ကြီးနား", "Myitkyina"),
      township("ဗန်းမော်", "Bhamo"),
      township("မိုးညှင်း", "Mohnyin"),
      township("မိုးကောင်း", "Mogaung"),
      township("ဖားကန့်", "Hpakant"),
      township("ဝိုင်းမော်", "Waingmaw"),
    ],
  },
  {
    value: "ကယားပြည်နယ်",
    label: "ကယားပြည်နယ် (Kayah)",
    townships: [
      township("လွိုင်ကော်", "Loikaw"),
      township("ဒီမောဆို", "Demoso"),
      township("ဖရူဆို", "Hpruso"),
      township("ဘောလခဲ", "Bawlakhe"),
    ],
  },
  {
    value: "ကရင်ပြည်နယ်",
    label: "ကရင်ပြည်နယ် (Kayin)",
    townships: [
      township("ဘားအံ", "Hpa-an"),
      township("မြဝတီ", "Myawaddy"),
      township("ကော့ကရိတ်", "Kawkareik"),
      township("သံတောင်ကြီး", "Thandaunggyi"),
      township("လှိုင်းဘွဲ့", "Hlaingbwe"),
      township("ဖာပွန်", "Hpapun"),
    ],
  },
  {
    value: "ချင်းပြည်နယ်",
    label: "ချင်းပြည်နယ် (Chin)",
    townships: [
      township("ဟားခါး", "Hakha"),
      township("ဖလမ်း", "Falam"),
      township("တီးတိန်", "Tedim"),
      township("မတူပီ", "Matupi"),
      township("မင်းတပ်", "Mindat"),
    ],
  },
  {
    value: "စစ်ကိုင်းတိုင်းဒေသကြီး",
    label: "စစ်ကိုင်းတိုင်းဒေသကြီး (Sagaing)",
    townships: [
      township("စစ်ကိုင်း", "Sagaing"),
      township("မုံရွာ", "Monywa"),
      township("ရွှေဘို", "Shwebo"),
      township("ကလေး", "Kalay"),
      township("ကသာ", "Katha"),
      township("ကန့်ဘလူ", "Kanbalu"),
      township("ယင်းမာပင်", "Yinmabin"),
      township("တမူး", "Tamu"),
    ],
  },
  {
    value: "တနင်္သာရီတိုင်းဒေသကြီး",
    label: "တနင်္သာရီတိုင်းဒေသကြီး (Tanintharyi)",
    townships: [
      township("ထားဝယ်", "Dawei"),
      township("မြိတ်", "Myeik"),
      township("ကော့သောင်း", "Kawthaung"),
      township("ပုလော", "Palaw"),
      township("သရက်ချောင်း", "Thayetchaung"),
    ],
  },
  {
    value: "ပဲခူးတိုင်းဒေသကြီး",
    label: "ပဲခူးတိုင်းဒေသကြီး (Bago)",
    townships: [
      township("ပဲခူး", "Bago"),
      township("ပြည်", "Pyay"),
      township("သာယာဝတီ", "Thayarwady"),
      township("တောင်ငူ", "Taungoo"),
      township("ညောင်လေးပင်", "Nyaunglebin"),
      township("ဒိုက်ဦး", "Daik-U"),
      township("ဖြူး", "Phyu"),
    ],
  },
  {
    value: "မကွေးတိုင်းဒေသကြီး",
    label: "မကွေးတိုင်းဒေသကြီး (Magway)",
    townships: [
      township("မကွေး", "Magway"),
      township("ပခုက္ကူ", "Pakokku"),
      township("မင်းဘူး", "Minbu"),
      township("ချောက်", "Chauk"),
      township("ရေနံချောင်း", "Yenangyaung"),
      township("ဂန့်ဂေါ", "Gangaw"),
      township("သရက်", "Thayet"),
    ],
  },
  {
    value: "မန္တလေးတိုင်းဒေသကြီး",
    label: "မန္တလေးတိုင်းဒေသကြီး (Mandalay)",
    townships: [
      township("ချမ်းအေးသာစံ", "Chanayethazan", [MANDALAY_CITY]),
      township("မဟာအောင်မြေ", "Mahaaungmye", [MANDALAY_CITY]),
      township("အောင်မြေသာစံ", "Aungmyethazan", [MANDALAY_CITY]),
      township("ချမ်းမြသာစည်", "Chanmyathazi", [MANDALAY_CITY]),
      township("ပြည်ကြီးတံခွန်", "Pyigyidagun", [MANDALAY_CITY]),
      township("အမရပူရ", "Amarapura", [MANDALAY_CITY]),
      township("ပုသိမ်ကြီး", "Patheingyi", [MANDALAY_CITY]),
      township("မတ္တရာ", "Madaya"),
      township("မိတ္ထီလာ", "Meiktila"),
      township("ညောင်ဦး", "Nyaung-U"),
      township("ကျောက်ဆည်", "Kyaukse"),
      township("မြင်းခြံ", "Myingyan"),
      township("တောင်သာ", "Taungtha"),
      township("ဝမ်းတွင်း", "Wundwin"),
      township("သပိတ်ကျင်း", "Thabeikkyin"),
      township("ပြင်ဦးလွင်", "Pyin Oo Lwin"),
    ],
  },
  {
    value: "မွန်ပြည်နယ်",
    label: "မွန်ပြည်နယ် (Mon)",
    townships: [
      township("မော်လမြိုင်", "Mawlamyine"),
      township("သထုံ", "Thaton"),
      township("ကျိုက်ထို", "Kyaikto"),
      township("ပေါင်", "Paung"),
      township("မုဒုံ", "Mudon"),
      township("ရေး", "Ye"),
      township("ချောင်းဆုံ", "Chaungzon"),
    ],
  },
  {
    value: "ရခိုင်ပြည်နယ်",
    label: "ရခိုင်ပြည်နယ် (Rakhine)",
    townships: [
      township("စစ်တွေ", "Sittwe"),
      township("ကျောက်ဖြူ", "Kyaukphyu"),
      township("သံတွဲ", "Thandwe"),
      township("မြောက်ဦး", "Mrauk-U"),
      township("ပုဏ္ဏားကျွန်း", "Ponnagyun"),
      township("အမ်း", "Ann"),
      township("တောင်ကုတ်", "Taungup"),
    ],
  },
  {
    value: "ရန်ကုန်တိုင်းဒေသကြီး",
    label: "ရန်ကုန်တိုင်းဒေသကြီး (Yangon)",
    townships: [
      township("အလုံ", "Ahlone", [YANGON_CITY]),
      township("ဗဟန်း", "Bahan", [YANGON_CITY]),
      township("ဗိုလ်တထောင်", "Botataung", [YANGON_CITY]),
      township("ကိုကိုးကျွန်း", "Cocokyun", [YANGON_CITY]),
      township("ဒဂုံ", "Dagon", [YANGON_CITY]),
      township("ဒဂုံဆိပ်ကမ်း", "Dagon Seikkan", [YANGON_CITY]),
      township("ဒလ", "Dala", [YANGON_CITY]),
      township("ဒေါပုံ", "Dawbon", [YANGON_CITY]),
      township("ဒဂုံမြို့သစ် (အရှေ့)", "East Dagon", [YANGON_CITY]),
      township("လှိုင်", "Hlaing", [YANGON_CITY]),
      township("လှိုင်သာယာ", "Hlaingtharya", [YANGON_CITY]),
      township("လှည်းကူး", "Hlegu", [YANGON_CITY]),
      township("မှော်ဘီ", "Hmawbi", [YANGON_CITY]),
      township("ထန်းတပင်", "Htantabin", [YANGON_CITY]),
      township("အင်းစိန်", "Insein", [YANGON_CITY]),
      township("ကမာရွတ်", "Kamayut", [YANGON_CITY]),
      township("ကော့မှူး", "Kawhmu", [YANGON_CITY]),
      township("ခရမ်း", "Kayan", [YANGON_CITY]),
      township("ကွမ်းခြံကုန်း", "Kungyangon", [YANGON_CITY]),
      township("ကျောက်တံတား", "Kyauktada", [YANGON_CITY]),
      township("ကျောက်တန်း", "Kyauktan", [YANGON_CITY]),
      township("ကြည့်မြင်တိုင်", "Kyimyindaing", [YANGON_CITY]),
      township("လမ်းမတော်", "Lanmadaw", [YANGON_CITY]),
      township("လသာ", "Latha", [YANGON_CITY]),
      township("မရမ်းကုန်း", "Mayangone", [YANGON_CITY]),
      township("မင်္ဂလာဒုံ", "Mingaladon", [YANGON_CITY]),
      township("မင်္ဂလာတောင်ညွန့်", "Mingalar Taung Nyunt", [YANGON_CITY]),
      township("ဒဂုံမြို့သစ် (မြောက်)", "North Dagon", [YANGON_CITY]),
      township("မြောက်ဥက္ကလာပ", "North Okkalapa", [YANGON_CITY]),
      township("ပန်းဘဲတန်း", "Pabedan", [YANGON_CITY]),
      township("ပုဇွန်တောင်", "Pazundaung", [YANGON_CITY]),
      township("စမ်းချောင်း", "Sanchaung", [YANGON_CITY]),
      township("ဆိပ်ကြီးခနောင်တို", "Seikkyi Kanaungto", [YANGON_CITY]),
      township("ရွှေပြည်သာ", "Shwepyitha", [YANGON_CITY]),
      township("ဒဂုံမြို့သစ် (တောင်)", "South Dagon", [YANGON_CITY]),
      township("တောင်ဥက္ကလာပ", "South Okkalapa", [YANGON_CITY]),
      township("တိုက်ကြီး", "Taikkyi", [YANGON_CITY]),
      township("တမွေ", "Tamwe", [YANGON_CITY]),
      township("သာကေတ", "Thaketa", [YANGON_CITY]),
      township("သန်လျင်", "Thanlyin", [YANGON_CITY]),
      township("သင်္ဃန်းကျွန်", "Thingangyun", [YANGON_CITY]),
      township("သုံးခွ", "Thongwa", [YANGON_CITY]),
      township("တွံတေး", "Twante", [YANGON_CITY]),
      township("ရန်ကင်း", "Yankin", [YANGON_CITY]),
    ],
  },
  {
    value: "ရှမ်းပြည်နယ်",
    label: "ရှမ်းပြည်နယ် (Shan)",
    townships: [
      township("တောင်ကြီး", "Taunggyi"),
      township("လားရှိုး", "Lashio"),
      township("ကျိုင်းတုံ", "Kengtung"),
      township("မူဆယ်", "Muse"),
      township("ကလော", "Kalaw"),
      township("ညောင်ရွှေ", "Nyaungshwe"),
      township("ဟိုပုံး", "Hopong"),
      township("သီပေါ", "Hsipaw"),
      township("ကျောက်မဲ", "Kyaukme"),
      township("မိုင်းဆတ်", "Monghsat"),
      township("တာချီလိတ်", "Tachileik"),
    ],
  },
  {
    value: "ဧရာဝတီတိုင်းဒေသကြီး",
    label: "ဧရာဝတီတိုင်းဒေသကြီး (Ayeyarwady)",
    townships: [
      township("ပုသိမ်", "Pathein"),
      township("ဟင်္သာတ", "Hinthada"),
      township("မြောင်းမြ", "Myaungmya"),
      township("မအူပင်", "Maubin"),
      township("ဖျာပုံ", "Pyapon"),
      township("ဘိုကလေး", "Bogale"),
      township("ကျုံပျော်", "Kyonpyaw"),
      township("ကျောင်းကုန်း", "Kyaunggon"),
      township("ငပုတော", "Ngapudaw"),
    ],
  },
  {
    value: "နေပြည်တော် ပြည်ထောင်စုနယ်မြေ",
    label: "နေပြည်တော် ပြည်ထောင်စုနယ်မြေ (Naypyidaw)",
    townships: [
      township("ဇေယျာသီရိ", "Zeyathiri", [NAYPYIDAW_CITY]),
      township("ဥတ္တရသီရိ", "Ottarathiri", [NAYPYIDAW_CITY]),
      township("ပုဗ္ဗသီရိ", "Pobbathiri", [NAYPYIDAW_CITY]),
      township("ဒက္ခိဏသီရိ", "Dekkhinathiri", [NAYPYIDAW_CITY]),
      township("ဇမ္ဗူသီရိ", "Zabuthiri", [NAYPYIDAW_CITY]),
      township("တပ်ကုန်း", "Tatkon", [NAYPYIDAW_CITY]),
      township("ပျဉ်းမနား", "Pyinmana", [NAYPYIDAW_CITY]),
      township("လယ်ဝေး", "Lewe", [NAYPYIDAW_CITY]),
    ],
  },
];

export type AddressParts = {
  region: string;
  township: string;
  city: string;
  detail: string;
};

const REGION_VALUES = new Set(MYANMAR_REGIONS.map((r) => r.value));
const TOWNSHIP_BY_VALUE = new Map<string, MyanmarTownship>();
const TOWNSHIP_REGION = new Map<string, string>();
const CITY_VALUES = new Set<string>();

for (const region of MYANMAR_REGIONS) {
  for (const ts of region.townships) {
    if (!TOWNSHIP_BY_VALUE.has(ts.value)) {
      TOWNSHIP_BY_VALUE.set(ts.value, ts);
      TOWNSHIP_REGION.set(ts.value, region.value);
    }
    for (const c of ts.cities) CITY_VALUES.add(c.value);
  }
}

/** Townships for a region only. Empty region → no townships (pick region first). */
export function getTownshipsForRegion(region: string): MyanmarTownship[] {
  if (!region) return [];
  return MYANMAR_REGIONS.find((r) => r.value === region)?.townships ?? [];
}

/** Cities for a township only. Empty township → no cities (pick township first). */
export function getCitiesForTownship(township: string): NamedPlace[] {
  if (!township) return [];
  return TOWNSHIP_BY_VALUE.get(township)?.cities ?? [];
}

export function findRegionForTownship(township: string): string {
  return TOWNSHIP_REGION.get(township) ?? "";
}

export function emptyAddressParts(): AddressParts {
  return { region: "", township: "", city: "", detail: "" };
}

/** Join filled parts into one address sentence for the Address column. */
export function composeAddress(parts: AddressParts): string | null {
  const bits = [parts.region, parts.township, parts.city, parts.detail]
    .map((v) => v.trim())
    .filter(Boolean);
  return bits.length ? bits.join("၊ ") : null;
}

/**
 * Split a stored address sentence back into parts.
 * Matches known region / township / city tokens; leftover text becomes detail.
 */
export function parseAddress(address: string | null | undefined): AddressParts {
  const raw = (address ?? "").trim();
  if (!raw || raw === "-") return emptyAddressParts();

  const tokens = raw
    .split(/\s*[၊,]\s*/)
    .map((t) => t.trim())
    .filter(Boolean);

  const parts = emptyAddressParts();
  const leftover: string[] = [];

  for (const token of tokens) {
    if (!parts.region && REGION_VALUES.has(token)) {
      parts.region = token;
      continue;
    }
    if (!parts.township && TOWNSHIP_BY_VALUE.has(token)) {
      parts.township = token;
      continue;
    }
    if (!parts.city && CITY_VALUES.has(token)) {
      parts.city = token;
      continue;
    }
    leftover.push(token);
  }

  if (tokens.length === 1 && !parts.region && !parts.township && !parts.city) {
    const one = tokens[0];
    const sortedRegions = [...REGION_VALUES].sort((a, b) => b.length - a.length);
    for (const value of sortedRegions) {
      if (one === value) return { ...emptyAddressParts(), region: value };
      if (one.startsWith(value)) {
        return {
          ...emptyAddressParts(),
          region: value,
          detail: one.slice(value.length).replace(/^[\s၊,–-]+/, "").trim(),
        };
      }
    }
    const sortedTownships = [...TOWNSHIP_BY_VALUE.keys()].sort((a, b) => b.length - a.length);
    for (const value of sortedTownships) {
      if (one === value) return { ...emptyAddressParts(), township: value };
      if (one.startsWith(value)) {
        return {
          ...emptyAddressParts(),
          township: value,
          detail: one.slice(value.length).replace(/^[\s၊,–-]+/, "").trim(),
        };
      }
    }
    const sortedCities = [...CITY_VALUES].sort((a, b) => b.length - a.length);
    for (const value of sortedCities) {
      if (one === value) return { ...emptyAddressParts(), city: value };
      if (one.startsWith(value)) {
        return {
          ...emptyAddressParts(),
          city: value,
          detail: one.slice(value.length).replace(/^[\s၊,–-]+/, "").trim(),
        };
      }
    }
    return { ...emptyAddressParts(), detail: one };
  }

  parts.detail = leftover.join("၊ ");
  return parts;
}
