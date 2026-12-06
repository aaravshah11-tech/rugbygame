/**
 * Real squads (private build). Ratings are game estimates, not official figures.
 *
 * Nations use the matchday 23s from round 6 of the 2026 Nations Championship (not Tonga/Samoa);
 * Premiership clubs use the matchday 23s from round 4 of 2026/27.
 *
 * Each line: "Name|OVR|traits|pos". 23 lines per team: shirts 1-15, then the bench in the
 * order 2, 1, 3, 4, 7, 9, 10, 13 (see BENCH_POS).
 * Traits bump one rating: P pace, S strength, K kicking, A passing, H handling, T tackling.
 * An exact value can follow, e.g. "K pace=87" (set after tuning).
 * pos (optional) is the player's natural position when it differs from the shirt slot.
 * role (optional, 5th field): C = captain, VC = vice-captain.
 * A squad may have fewer than 23 (school sides): 15 starters, then whoever is on the bench.
 * To change a player, just edit the line.
 */
export const BENCH_POS = [2, 1, 3, 4, 7, 9, 10, 13];

export const REAL_SQUADS: Record<string, string> = {
  // BGS U16A, latest team sheet. Standbys go on the bench; HT Searle (standby) plays 8.
  // A Shah starts at 14: the biggest, strongest and fastest player in the game. Rated 90:
  // pace and strength 99, everything else 50 (Dec 2026).
  // OF Ketterer (14 on the sheet) and T Garner are on the bench; AA Reavley starts at 6.
  // Ratings are spread by role so each player plays differently: Searle the big carrier, Webber
  // the leader in midfield, Hargreaves and Reavley the tacklers, Davis and Ketterer the kickers.
  // Ratings set with the player who knows them (Nov 2026). C Ellis is the liability; E Nagata (pace 75) is a bench back.
  // R Armoogum is rated 1 and comes in every Ultimate Team pack (Dec 2026).
  BGS: `
MA Wright|72|pace=58 strength=84 passing=55 kicking=32 tackling=68 handling=58
GL Collinson|72|pace=66 strength=72 passing=74 kicking=20 tackling=72 handling=74||VC
JD Millard|63|pace=30 strength=82 passing=45 kicking=20 tackling=58 handling=38
B Collier|72|pace=32 strength=90 passing=55 kicking=25 tackling=72 handling=66
TJ Hargreaves|75|pace=60 strength=86 passing=52 kicking=30 tackling=86 handling=58||VC
AA Reavley|78|pace=68 strength=88 passing=45 kicking=35 tackling=84 handling=78|6|VC
HJ Want|78|pace=84 strength=58 passing=76 kicking=42 tackling=86 handling=84
HT Searle|83|pace=80 strength=92 passing=68 kicking=40 tackling=82 handling=82
LJ Vanstone|73|pace=62 strength=48 passing=76 kicking=86 tackling=40 handling=74||VC
SE Davis|80|pace=87 strength=62 passing=82 kicking=88 tackling=66 handling=76||VC
AO Griffiths|79|pace=86 strength=68 passing=74 kicking=60 tackling=74 handling=84|11
B Webber|84|pace=80 strength=90 passing=88 kicking=60 tackling=96 handling=72||C
LR Durrance|68|pace=76 strength=70 passing=50 kicking=40 tackling=74 handling=76
A Shah|90|pace=99 strength=99 passing=50 kicking=50 tackling=50 handling=50 size=1.14 ovr=90
HA Vieten-Kay|74|pace=78 strength=60 passing=66 kicking=72 tackling=48 handling=86
MP Medwell|76|pace=66 strength=78 passing=68 kicking=25 tackling=80 handling=72
T Garner|71|pace=64 strength=72 passing=58 kicking=30 tackling=82 handling=66|6
OF Ketterer|78|pace=88 strength=64 passing=66 kicking=74 tackling=62 handling=82|15
C Ellis|32|pace=34 strength=40 passing=28 kicking=20 tackling=26 handling=28|4
E Nagata|70|pace=75 strength=64 passing=70 kicking=50 tackling=70 handling=74|13
R Armoogum|1|pace=1 strength=1 passing=1 kicking=1 tackling=1 handling=1|11`,
  ENG: `
Fin Baxter|81|
Jamie George|83|
Joe Heyes|80|
Maro Itoje|89|T
Alex Coles|81|
Ollie Chessum|86|
Ben Curry|83|T
Ben Earl|88|P
Jack van Poortvliet|81|
Fin Smith|86|K
Will Joseph|79|P
Seb Atkinson|81|
Henry Slade|83|A
Tommy Freeman|88|P
George Furbank|84|HA
Luke Cowan-Dickie|82|
Ellis Genge|86|S
Will Stuart|82|
George Martin|82|S
Greg Fisilau|81|S
Henry Pollock|85|P|7
Ben Spencer|80|A|9
Marcus Smith|85|KP|10`,
  FRA: `
Jean-Baptiste Gros|84|
Peato Mauvaka|87|P
Sipili Falatea|80|
Florian Verhaeghe|79|
Mickaël Guillard|81|
Esteban Capilla|78|
Charles Ollivon|85|T
Anthony Jelonch|83|S
Antoine Dupont|95|PAH
Matthieu Jalibert|86|KP
Louis Bielle-Biarrey|89|P
Yoram Moefana|84|
Kalvin Gourgues|80|P
Aaron Grandidier-Nkanang|78|P
Théo Attissogbe|83|P
Maxime Lamothe|76|
Jefferson Poirot|77|
Régis Montagne|76|
Tyler Duguid|77|
Cameron Woki|83|
Grégory Alldritt|88|H|8
Maxime Lucu|80|A|9
Émilien Gailleton|83|`,
  IRE: `
Andrew Porter|87|S
Rónan Kelleher|84|
Tadhg Furlong|85|S
Joe McCarthy|87|
Tadhg Beirne|87|T
Ryan Baird|83|
Josh van der Flier|86|T
Dan Sheehan|88|P
Jamison Gibson-Park|88|A
Sam Prendergast|85|K
Mack Hansen|85|H
Stuart McCloskey|83|S
Robbie Henshaw|84|
Robert Baloucoune|80|P
Hugo Keenan|86|H
Tom Stewart|78|
Tom O'Toole|77|
Thomas Clarkson|78|
James Ryan|84|
Nick Timoney|80|
Craig Casey|81|
Ciarán Frawley|80|K
Bundee Aki|85|S|12`,
  ITA: `
Danilo Fischetti|80|
Giacomo Nicotera|79|
Simone Ferrari|79|
Niccolò Cannone|81|
Alessandro Ortombina|75|
Ross Vintcent|81|
Manuel Zuliani|79|
Lorenzo Cannone|82|
Stephen Varney|79|
Domingo Miotti|76|K
Monty Ioane|82|P
Leonardo Marin|78|
Paolo Odogwu|77|P
Ange Capuozzo|84|P
Tommaso Allan|78|K
Gianmarco Lucchesi|76|
Muhamed Hasa|73|
Marco Riccioni|78|
Federico Ruzza|80|
Enoh Opoku-Gyamfi|74|
Samuele Locatelli|73|
Alessandro Garbisi|76||9
Federico Mori|77|S`,
  SCO: `
Nathan McBeth|76|
Gregor Hiddleston|76|
Zander Fagerson|84|
Jonny Gray|82|
Max Williamson|77|
Liam McConnell|76|
Ollie Leatherbarrow|76|
Matt Fagerson|83|
Jamie Dobie|80|
Tom Jordan|79|K
Kyle Rowe|79|P
Rory Hutchinson|79|
Stafford McDowall|80|
Darcy Graham|84|P
Ollie Smith|78|
Seb Stephen|73|
Rory Sutherland|79|
Will Hurd|75|
Gregor Brown|79|
Magnus Bradbury|79|
Freddie Douglas|74||7
George Horne|78|P|9
Blair Kinghorn|85|PK|15`,
  WAL: `
Nicky Smith|76|
Dewi Lake|81|
Archie Griffin|78|S
Dafydd Jenkins|81|
Ben Carter|79|
Alex Mann|78|
Jac Morgan|85|T
Aaron Wainwright|80|
Tomos Williams|81|
Sam Costelow|77|K
Josh Adams|80|
Max Llewellyn|79|
Eddie James|76|
Louis Rees-Zammit|83|P
Blair Murray|78|
Ryan Elias|76|
Gareth Thomas|77|
Dillon Lewis|76|
Taine Plumtree|77||6
Kane James|72|
Reuben Morgan-Williams|74|
Joe Hawkins|77||12
Louie Hennessey|77|P`,
  NZL: `
Ethan de Groot|84|S
Codie Taylor|86|
Fletcher Newell|81|
Scott Barrett|86|
Fabian Holland|83|
Tupou Vaa'i|85|
Peter Lakai|82|
Wallace Sititi|86|P
Cam Roigard|87|P
Damian McKenzie|86|KP
Josh Moorby|79|P
Jordie Barrett|87|SK
Anton Lienert-Brown|83|
Will Jordan|90|PH
Beauden Barrett|87|KP
Asafo Aumua|81|S
George Bower|80|
Pasilio Tosi|79|
Anton Segner|78||6
Leicester Fainga'anuku|84|S|11
Cortez Ratima|83|
Richie Mo'unga|87|KA
Rieko Ioane|85|P`,
  RSA: `
Ox Nché|85|S
Malcolm Marx|89|S
Wilco Louw|83|S
Eben Etzebeth|90|ST
Franco Mostert|85|T
Siya Kolisi|86|T
Pieter-Steph du Toit|90|T
Cameron Hanekom|83|P
Morné van den Berg|82|P
Sacha Feinberg-Mngomezulu|88|KP
Ethan Hooker|83|P
Damian de Allende|87|S
Jesse Kriel|86|T
Kurt-Lee Arendse|87|P
Damian Willemse|85|K
Jan-Hendrik Wessels|80|
Gerhard Steenekamp|82|
Thomas du Toit|85|S
Lood de Jager|83|
Paul de Villiers|79|
Marco van Staden|81|T|7
Grant Williams|84|P|9
Canan Moodie|83|P|14`,
  AUS: `
Isaac Kailea|76|
Brandon Paenga-Amosa|77|
Taniela Tupou|84|S
Josh Canham|78|
Tom Hooper|78|
Rob Valetini|86|S
Carlo Tizzano|83|T
Harry Wilson|84|
Ryan Lonergan|78|
Carter Gordon|78|K
Harry Potter|80|P
Len Ikitau|84|
Joseph-Aukuso Suaalii|86|SP
Max Jorgensen|85|P
Tom Wright|81|
Billy Pollard|78|
Angus Bell|82|
Allan Alaalatoa|79|
Jeremy Williams|78|
Fraser McReight|85|T
Kalani Thomas|75|
Ben Donaldson|77|K
Filipo Daugunu|78|P|11`,
  ARG: `
Boris Wenger|76|
Julián Montoya|85|
Francisco Moreno|77|
Guido Petti|82|
Tomás Lavanini|80|S
Juan Martín González|84|T
Juan Martín Scelzo|76|
Facundo Isa|81|S
Simón Benítez Cruz|78|
Tomás Albornoz|82|K
Ignacio Mendy|80|P
Santiago Chocobares|82|S
Lucio Cinti|80|
Bautista Delguy|80|P
Gerónimo Prisciantelli|77|
Facundo Bosch|73|
Mayco Vivas|77|
Joel Sclavi|80|
Efraín Elías|74|
Pedro Rubiolo|82||5
Pablo Matera|84|S|6
Agustín Moyano|73||9
Rodrigo Isgró|79|P|14`,
  FIJ: `
Peni Ravai|76|
Tevita Ikanivere|78|
Luke Tagi|75|
Setareki Turagacoke|75|
Isoa Nasilasila|77|
Mesake Vocevoce|76|
Kitione Salawa|76|
Nathan Hughes|79|S
Frank Lomani|80|
Ben Volavola|77|K
Jiuta Wainiqolo|83|P
Josua Tuisova|85|S
Setareki Bituniyata|77|P
Selestino Ravutaumada|83|P
Ponipate Loganimasi|76|P
Zuriel Togiatama|72|
Vilikesa Nairau|73|
Marika Parker|72|
Joseva Tamani|73|
Etonia Waqa|73|
Terio Tamani|72|
Caleb Muntz|78|K
Iosefo Masi|76|`,
  JPN: `
Sojiro Otsuka|73|
Kenji Sato|73|
Ryosuke Iwaihara|72|
Jack Cornelsen|77|
Warner Dearns|82|S
Ben Gunter|78|
Kenji Shimokawa|76|
Faulua Makisi|79|
Naoto Saito|78|P
Shinya Komura|75|K
Jone Naikabula|78|P
Charlie Lawrence|77|
Jisu Lee|75|
Kazuma Ueda|74|P
Takuro Matsunaga|75|
Mamoru Harada|73|
Yota Kamimori|72|
Taufa Latu|73|
Michael Stolberg|73|
Ruan Botha|75||5
Tiennan Costley|75||12
Shinobu Fujiwara|74||9
Riku Kitahara|72|`,
  TGA: `
Siegfried Fisi'ihoi|75|
Paula Ngauamo|76|
Ben Tameifuna|77|S
Halaleva Fifita|74|
Adam Coleman|79|
Tanginoa Halaifonua|75|
Sione Talitui|75|
Vaea Fifita|80|P
Augustine Pulu|76|
William Havili|76|K
Solomone Kata|78|
Malakai Fekitoa|82|S
Pita Ahki|77|
Afusipa Taumoepeau|76|P
Charles Piutau|82|P
Sam Moli|72|
Feao Fotuaika|73|
Tau Koloamatangi|72|
Samiuela Lousi|73|
Solomone Funaki|73|
Sonatane Takulua|75|
Patrick Pellegrini|74|
George Moala|76|S`,
  SAM: `
James Lay|75|
Seilala Lam|74|
Michael Alaalatoa|77|
Theo McFarland|78|
Chris Vui|77|
Taleni Seu|75|
Fritz Lee|77|
Steven Luatua|78|
Jonathan Taumateine|74|
Christian Leali'ifano|76|K
Nigel Ah Wong|76|P
Lima Sopoaga|77|K
Tumua Manu|77|
Ben Lam|78|P
Duncan Paia'aua|77|
Sama Malolo|72|
Jordan Lay|73|
Paul Alo-Emile|73|
Brian Alainu'uese|73|
Alamanda Motuga|75|
Melani Matavao|74|
D'Angelo Leuila|74|K
Ulupano Seuteni|75|`,

  // ---- Premiership clubs ----
  BTH: `
Beno Obano|80|S
Kepu Tuipulotu|76|
Archie Griffin|78|S
Enoch Opoku-Gyamfi|77|P
Charlie Ewels|81|
Josh Bayliss|81|
Guy Pepper|82|
Miles Reid|80|
Ben Spencer|82|A
Finn Russell|89|KA
Tyler Offiah|78|P
Cameron Redpath|82|
Ollie Lawrence|85|S
Louie Hennessey|77|P
Santi Carreras|83|K
Dan Frost|75|
Scott Kirk|74|
Kieran Verden|74|
Ross Molony|79|
Ted Hill|82|
Tom Carr-Smith|76|
Ciaran Donoghue|74|K
Arthur Green|73|`,
  BRS: `
Ellis Genge|86|S
Tomas Gwilliam|73|
Lovejoy Chawatama|76|
Pedro Rubiolo|82|
Joe Batley|78|
Steven Luatua|78|
Fitz Harding|81|T
Benjamin Grondona|79|S
Harry Randall|81|P
AJ MacGinty|80|K
Gabriel Ibitoye|80|P
James Williams|77|
Matias Moroni|79|
Louis Rees-Zammit|83|P
Tom Jordan|78|
Sol Moody|72|
Jake Woolmore|75|
Jimmy Halliwell|73|
Josh Caulfield|74|
Joe Owen|76|
Kieran Marmion|76|
Jack Bates|73|K
Luka Ivanishvili|72|`,
  EXE: `
Nika Abuladze|75|
Jack Yeandle|78|
Josh Iosefa-Scott|76|
Tom Hooper|76|
Dafydd Jenkins|81|
Ethan Roots|80|S
Ross Vintcent|81|
Greg Fisilau|81|S
Sam Wolstenholme|74|
Harvey Skinner|77|K
Ben Hammersley|75|
Will Butt|74|
Henry Slade|83|A
Zack Wimbush|73|P
Olly Woodburn|76|
Max Norey|74|
Ethan Burger|72|
Jimmy Roots|72|
Harry Wilson|72|
Kane James|72|
Stephen Varney|79|
Will Haydon-Wood|74|
Sam Harris|72|`,
  GLO: `
Val Rapava-Ruskin|78|
Seb Blake|77|
Ciaran Knight|76|
Jean Kleyn|80|S
Arthur Clark|78|
Freddie Thomas|78|
Jac Morgan|85|T
Jack Clement|78|
Caolan Englefield|76|
Charlie Atkinson|78|K
Will Knight|76|P
Max Llewellyn|79|
Will Joseph|78|
Ollie Thorley|77|P
George Barton|78|K
Jack Innard|74|
Dian Bleuler|74|
Afo Fasogbon|75|S
Will Trenholm|74|
Lewis Ludlow|77|T
Dan Robson|75|
Max Knight|74|K
Ben Redshaw|73|`,
  LEI: `
Archie van der Flier|75|
Jamie Blamire|76|
Joe Heyes|79|
Cameron Henderson|77|
Ollie Chessum|86|
Aaron Wainwright|80|
Finn Carnduff|76|
Olly Cracknell|77|
Jack van Poortvliet|81|
Billy Searle|76|K
Gabriel Hamer-Webb|76|P
Solomone Kata|78|
Will Wand|77|
Adam Radwan|79|P
Freddie Steward|84|H
Richie Asiata|75|
Tarek Haffar|73|
Will Hurd|74|
James Thompson|73|
Joaquin Moro|75|
Tom Whiteley|75|
Orlando Bailey|77|K
George Pearson|72|`,
  LDN: `
Rhys Carré|77|
Theo Dan|80|P
Marcus Street|77|
Maro Itoje|89|T
George Martin|81|S
Nathan Michelow|74|
Andy Onyeama-Christie|79|
Ben Earl|88|P
Tomos Williams|81|
Fergus Burke|79|K
Rotimi Segun|79|P
Nick Tompkins|78|
Lucio Cinti|80|
Jack Bracken|73|P
Max Malins|80|P
Jamie George|83|
Alex O'Driscoll|72|
Alec Clarey|76|
Hugh Tizard|79|
Nick Isiekwe|77||7
Juan Martín González|84|T|6
Tom James|73||9
Angus Hall|73||13`,
  LDW: `
Fin Baxter|80|
Sam Riley|75|
Ollie Streeter|74|
James Dun|74|
Kieran Treadwell|77|
Jack Kenningham|77|
Seb Driscoll|74|
Lucas Schmid|74|
Will Porter|74|
Marcus Smith|85|KP
Cadan Murley|81|P
Bryn Bradley|73|
Luke Northmore|79|
Rodrigo Isgró|79|P
George Furbank|84|HA
Jimmy Staples|72|
Will Hobson|72|
Pedro Delgado|75|
Elliot Williams|72|
Harry Browne|72|
Will Evans|79|T|7
Lucas Friday|74||10
Nick David|77|P|11`,
  NEW: `
Pouri Rakete-Stones|76|
George McGuigan|77|
Elliot Millar Mills|77|
Oscar Usher|74|
Cam Jordan|75|
Max Hicks|74|
Tom Christie|79|T
Hoskins Sotutu|81|S
Simón Benítez Cruz|77|
Brett Connon|75|K
Werner Kok|77|P
Will Rigg|76|
Chris Harris|78|T
Christian Wade|79|P
Josh Hodge|77|K
Zuriel Togiatama|72|
Tom West|72|
Francisco Moreno|73|
Rusi Tuima|77|
Sam Graham|75||7
Ollie Leatherbarrow|72||9
James Elliott|72|
Zack Henry|72|K`,
  NOR: `
Emmanuel Iyogun|79|
Curtis Langdon|80|
Cleopas Kundiona|75|
Alex Coles|80|
Ed Prowse|74|
Josh Kemeny|80|
Tom Pearson|78|
Henry Pollock|84|P
Alex Mitchell|85|A
Fin Smith|85|K
George Hendy|80|P
Fraser Dingwall|82|
Rory Hutchinson|79|
Tommy Freeman|87|P
James Pater|74|
Robbie Smith|74|
Danilo Fischetti|80|
Ion Neculai|73|
JJ van der Mescht|76|
Tom Lockett|75||7
Archie McParland|76||9
Callum Chick|76||8
Ollie Sleightholme|83|P|11`,
  SAL: `
Nicky Smith|76|
Luke Cowan-Dickie|82|
Tomas Francis|79|S
Ernst van Rhyn|78|
Ben Bamber|76|
Christ Tshiunza|78|P
Ben Curry|83|T
Tom Curry|87|T
Dom Hanson|73|
George Ford|85|KA
Tom O'Flaherty|76|P
Rekeiti Ma'asi-White|76|S
Joe Marchant|81|
Tom Roebuck|82|P
Joe Carpenter|79|
Nathan Jibulu|74|
Si McIntyre|73|
Asher Opoku-Fordjour|81|S
Elia Canakaivata|78|
Sam Dugdale|77|
Alex Lozowski|76||12
Marius Louw|76||13
Arron Reed|78|P|14`,
};

export interface RealLine {
  first: string;
  last: string;
  ovr: number;
  traits: string;
  /** natural position when it differs from the shirt slot (e.g. a centre on the scrum-half bench spot) */
  pos?: number;
  /** captain / vice-captain */
  role?: 'C' | 'VC';
}

export function parseSquad(id: string): RealLine[] | null {
  const raw = REAL_SQUADS[id];
  if (!raw) return null;
  return raw
    .trim()
    .split('\n')
    .map((l) => {
      const [name, ovr, traits = '', pos = '', role = ''] = l.split('|');
      const parts = name.trim().split(' ');
      const r = role.trim();
      return { first: parts[0], last: parts.slice(1).join(' ') || parts[0], ovr: Number(ovr), traits: traits.trim(), pos: pos ? Number(pos) : undefined, role: r === 'C' || r === 'VC' ? r : undefined };
    });
}
