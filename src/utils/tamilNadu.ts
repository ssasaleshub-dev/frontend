/** The 38 districts of Tamil Nadu. */
export const TN_DISTRICTS = [
  'Ariyalur', 'Chengalpattu', 'Chennai', 'Coimbatore', 'Cuddalore', 'Dharmapuri', 'Dindigul', 'Erode', 'Kallakurichi', 'Kancheepuram',
  'Kanniyakumari', 'Karur', 'Krishnagiri', 'Madurai', 'Mayiladuthurai', 'Nagapattinam', 'Namakkal', 'Nilgiris', 'Perambalur', 'Pudukkottai',
  'Ramanathapuram', 'Ranipet', 'Salem', 'Sivaganga', 'Tenkasi', 'Thanjavur', 'Theni', 'Thoothukudi', 'Tiruchirappalli', 'Tirunelveli',
  'Tirupathur', 'Tiruppur', 'Tiruvallur', 'Tiruvannamalai', 'Tiruvarur', 'Vellore', 'Viluppuram', 'Virudhunagar',
] as const;

export const OUTSIDE_TN = 'Outside Tamil Nadu';

/** Taluks and other names that the map gives in place of the district. */
const ALSO: Record<string, string> = {
  Ariyalur: 'Sendurai, Udayarpalayam, Andimadam',
  Chengalpattu: 'Tambaram, Pallavaram, Vandalur, Tiruporur, Thirukazhukundram, Madurantakam, Cheyyur, Chengalpet',
  Chennai: 'Guindy, Ambattur, Alandur, Sholinganallur, Madhavaram, Maduravoyal, Mylapore, Egmore, Velachery, Purasawalkam, Tondiarpet, Perambur, Aminjikarai, Ayanavaram, Mambalam, Tiruvottiyur',
  Coimbatore: 'Pollachi, Mettupalayam, Sulur, Annur, Perur, Madukkarai, Kinathukadavu, Valparai, Anaimalai, Kovai',
  Cuddalore: 'Chidambaram, Panruti, Virudhachalam, Kurinjipadi, Kattumannarkoil, Tittakudi, Neyveli, Bhuvanagiri',
  Dharmapuri: 'Harur, Palacode, Pennagaram, Pappireddipatti, Karimangalam, Nallampalli',
  Dindigul: 'Palani, Oddanchatram, Kodaikanal, Natham, Nilakottai, Vedasandur, Athoor, Gujiliamparai',
  Erode: 'Gobichettipalayam, Bhavani, Perundurai, Sathyamangalam, Anthiyur, Modakurichi, Kodumudi, Nambiyur, Thalavadi',
  Kallakurichi: 'Ulundurpet, Sankarapuram, Chinnasalem, Tirukoilur, Kalvarayan Hills',
  Kancheepuram: 'Kanchipuram, Sriperumbudur, Uthiramerur, Walajabad, Kundrathur',
  Kanniyakumari: 'Kanyakumari, Agastheeswaram, Thovalai, Kalkulam, Vilavancode, Nagercoil, Killiyoor, Thiruvattar',
  Karur: 'Aravakurichi, Kulithalai, Krishnarayapuram, Kadavur, Manmangalam, Pugalur',
  Krishnagiri: 'Hosur, Denkanikottai, Pochampalli, Uthangarai, Bargur, Shoolagiri, Anchetty',
  Madurai: 'Melur, Usilampatti, Vadipatti, Peraiyur, Tirumangalam, Thirupparankundram, Kalligudi',
  Mayiladuthurai: 'Sirkazhi, Kuthalam, Tharangambadi',
  Nagapattinam: 'Vedaranyam, Kilvelur, Thirukkuvalai',
  Namakkal: 'Rasipuram, Tiruchengode, Paramathi Velur, Sendamangalam, Kumarapalayam, Kolli Hills, Mohanur',
  Nilgiris: 'The Nilgiris, Udhagamandalam, Ooty, Coonoor, Kotagiri, Gudalur, Pandalur, Kundah',
  Perambalur: 'Veppanthattai, Kunnam, Alathur',
  Pudukkottai: 'Kulathur, Alangudi, Aranthangi, Avudaiyarkoil, Gandarvakottai, Illuppur, Karambakkudi, Manamelkudi, Ponnamaravathi, Thirumayam, Viralimalai',
  Ramanathapuram: 'Rameswaram, Paramakudi, Mudukulathur, Kamuthi, Kadaladi, Tiruvadanai, Keelakarai',
  Ranipet: 'Wallajah, Walajapet, Arakkonam, Arcot, Nemili, Sholinghur, Kalavai',
  Salem: 'Attur, Mettur, Omalur, Sankari, Edappadi, Yercaud, Gangavalli, Vazhapadi, Kadayampatti, Pethanaickenpalayam',
  Sivaganga: 'Sivagangai, Karaikudi, Devakottai, Manamadurai, Ilayangudi, Kalaiyarkoil, Thiruppuvanam, Singampunari',
  Tenkasi: 'Sankarankovil, Shenkottai, Kadayanallur, Sivagiri, Alangulam, Thiruvengadam, Veerakeralampudur',
  Thanjavur: 'Kumbakonam, Pattukkottai, Orathanadu, Papanasam, Peravurani, Thiruvaiyaru, Thiruvidaimarudur, Budalur',
  Theni: 'Periyakulam, Bodinayakanur, Uthamapalayam, Andipatti, Cumbum',
  Thoothukudi: 'Tuticorin, Kovilpatti, Ettayapuram, Tiruchendur, Srivaikuntam, Ottapidaram, Vilathikulam, Sathankulam, Eral, Kayathar',
  Tiruchirappalli: 'Trichy, Tiruchi, Srirangam, Lalgudi, Manapparai, Musiri, Thuraiyur, Thottiyam, Mannachanallur, Marungapuri, Thiruverumbur',
  Tirunelveli: 'Palayamkottai, Ambasamudram, Nanguneri, Radhapuram, Cheranmahadevi, Manur, Thisayanvilai',
  Tirupathur: 'Ambur, Vaniyambadi, Natrampalli',
  Tiruppur: 'Tirupur, Avinashi, Dharapuram, Kangeyam, Palladam, Udumalaipettai, Udumalpet, Madathukulam, Uthukuli',
  Tiruvallur: 'Avadi, Poonamallee, Ponneri, Gummidipoondi, Tiruttani, Uthukottai, Pallipattu, RK Pet',
  Tiruvannamalai: 'Arani, Cheyyar, Vandavasi, Polur, Chengam, Kalasapakkam, Thandarampattu, Chetpet, Kilpennathur, Jamunamarathur, Vembakkam',
  Tiruvarur: 'Mannargudi, Nannilam, Kodavasal, Needamangalam, Thiruthuraipoondi, Valangaiman, Koothanallur, Muthupettai',
  Vellore: 'Katpadi, Gudiyatham, Anaicut, Pernambut, KV Kuppam',
  Viluppuram: 'Villupuram, Tindivanam, Gingee, Vanur, Vikravandi, Marakkanam, Kandachipuram, Melmalaiyanur',
  Virudhunagar: 'Aruppukkottai, Sivakasi, Rajapalayam, Srivilliputhur, Sattur, Tiruchuli, Kariapatti, Vembakottai, Watrap',
};

/** One spelling for the many ways a Tamil name is written: Thiruvarur and Tiruvarur, Thoothukkudi and Thoothukudi. */
export const plainName = (text: string): string =>
  text
    .normalize('NFD')
    .toLowerCase()
    .replace(/\b(taluk|district|corporation|north|south|east|west|central)\b/g, '')
    .replace(/(north|south|east|west)$/, '')
    .replace(/[^a-z]/g, '')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/zh/g, 'l')
    .replace(/oo/g, 'u')
    .replace(/ee/g, 'i')
    .replace(/w/g, 'v')
    .replace(/chch/g, 'ch')
    .replace(/(.)\1+/g, '$1');

const BY_NAME = new Map<string, string>(
  TN_DISTRICTS.flatMap((d) => [d, ...ALSO[d].split(', ')].map((name) => [plainName(name), d] as [string, string]))
);

/** The district that a place belongs to, from the names the map gives for it; empty when it is not certain. */
export function districtOf(names: (string | undefined)[], lat?: number): string {
  for (const name of names) {
    const found = name && BY_NAME.get(plainName(name));
    // Sivaganga has a taluk with the same name as the northern district
    if (found) return found === 'Tirupathur' && lat !== undefined && lat < 11 ? 'Sivaganga' : found;
  }
  return '';
}

/** Districts whose name, or a town in them, starts with the typed text. */
export function districtsLike(typed: string): string[] {
  const start = plainName(typed);
  if (start.length < 2) return [];
  const direct = TN_DISTRICTS.filter((d) => plainName(d).startsWith(start));
  const byTown = [...BY_NAME].filter(([name]) => name.startsWith(start)).map(([, d]) => d);
  return [...new Set([...direct, ...byTown])];
}
