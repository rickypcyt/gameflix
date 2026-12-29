// Juegos del demo. Las imágenes se cargan desde Steam, Nintendo y libretro-thumbnails.
import type { Game, Wish } from "../src/api";
import { t } from "../src/i18n";

export const steamArt = (app: number) => {
  const url = `https://cdn.cloudflare.steamstatic.com/steam/apps/${app}/`;
  return { cover: `${url}library_600x900_2x.jpg`, hero: `${url}library_hero.jpg`, logo: `${url}logo.png` };
};
const box = (system: string, name: string) => ({
  cover: `https://raw.githubusercontent.com/libretro-thumbnails/${system}/master/Named_Boxarts/${encodeURIComponent(name)}.png`,
  hero: null,
  logo: null,
});
const nintendo = (cover: string, hero: string) => {
  const url = "https://www.nintendo.com/eu/media/images/";
  return { cover: url + cover, hero: url + hero, logo: null };
};
const GC = "Nintendo_-_GameCube";
const DS = "Nintendo_-_Nintendo_DS";
const PS1 = "Sony_-_PlayStation";
const PS2 = "Sony_-_PlayStation_2";
const BOX = "05_packshots/games_13/nintendo_switch_8/";
const WIDE = "10_share_images/games_15/";

type Entry = Pick<Game, "id" | "title" | "platform" | "year" | "developer" | "description" | "genres"> &
  Pick<Game, "cover" | "hero" | "logo"> & { emulator?: string; hours?: number; controls?: [string, string][] };

const list: Entry[] = [
  { id: "elden-ring", title: "Elden Ring", platform: "steam", year: 2022, developer: "FromSoftware", genres: ["Acción", "Rol"], hours: 86, ...steamArt(1245620),
    description: t("Un mundo abierto enorme y nada amable: eliges hacia dónde ir, y casi siempre hay algo más fuerte que tú esperando.", "A huge open world that is never kind: you choose where to go, and something stronger than you is almost always waiting."),
    controls: [["W A S D", t("Stick izquierdo · Moverse", "Stick izquierdo · Move")], ["Espacio", t("B · Esquivar", "B · Dodge")], ["E", t("Y · Interactuar", "Y · Interact")], ["R", t("X · Usar objeto", "X · Use item")], ["F", t("A · Saltar", "A · Jump")]] },
  { id: "hollow-knight", title: "Hollow Knight", platform: "steam", year: 2017, developer: "Team Cherry", genres: ["Acción", "Aventura", "Indie"], hours: 41, ...steamArt(367520),
    description: t("Un caballero diminuto baja a un reino de insectos en ruinas, dibujado a mano de punta a punta.", "A tiny knight descends into a ruined kingdom of insects, drawn by hand from end to end.") },
  { id: "hades", title: "Hades", platform: "steam", year: 2020, developer: "Supergiant Games", genres: ["Acción", "Indie", "Rol"], hours: 63, ...steamArt(1145360),
    description: t("El hijo de Hades intenta escapar del inframundo. Cada intento fallido cuenta un poco más de su historia.", "The son of Hades tries to escape the underworld. Every failed attempt tells a little more of his story.") },
  { id: "stardew", title: "Stardew Valley", platform: "steam", year: 2016, developer: "ConcernedApe", genres: ["Indie", "Rol", "Simuladores"], hours: 112, ...steamArt(413150),
    description: t("Heredas una granja abandonada y un pueblo entero por conocer. Un día más y lo dejas.", "You inherit an abandoned farm and a whole town to get to know. Just one more day, then you'll stop.") },
  { id: "red-dead-2", title: "Red Dead Redemption 2", platform: "steam", year: 2019, developer: "Rockstar Games", genres: ["Acción", "Aventura"], hours: 74, ...steamArt(1174180),
    description: t("Los últimos meses de una banda de forajidos, cuando el Salvaje Oeste ya se acaba.", "The last months of a gang of outlaws, as the Wild West comes to an end.") },
  { id: "balatro", title: "Balatro", platform: "steam", year: 2024, developer: "LocalThunk", genres: ["Casual", "Indie", "Estrategia"], hours: 38, ...steamArt(2379780),
    description: t("Póker con trampas: junta comodines hasta que una pareja de doses valga millones.", "Poker with cheating: stack jokers until a pair of twos is worth millions.") },
  { id: "portal-2", title: "Portal 2", platform: "steam", year: 2011, developer: "Valve", genres: ["Acción", "Aventura"], hours: 11, ...steamArt(620),
    description: t("Puzles con portales y la inteligencia artificial más rencorosa de los videojuegos.", "Portal puzzles and the most spiteful artificial intelligence in video games.") },
  { id: "san-andreas", title: "Grand Theft Auto: San Andreas", platform: "pc", year: 2004, developer: "Rockstar North", genres: ["Acción"], hours: 57, ...steamArt(12120),
    description: t("CJ vuelve a Grove Street y acaba recorriendo un estado entero.", "CJ comes back to Grove Street and ends up crossing an entire state."),
    controls: [["W A S D", t("Moverse y conducir", "Move and drive")], ["Enter", t("Subir o bajar del coche", "Get in or out of the car")], ["Shift", t("Correr", "Run")], ["Espacio", t("Saltar y freno de mano", "Jump and handbrake")], ["M", t("Mapa", "Map")]] },
  { id: "celeste", title: "Celeste", platform: "pc", year: 2018, developer: "Maddy Makes Games", genres: ["Acción", "Aventura", "Indie", "Plataformas"], hours: 19, ...steamArt(504230),
    description: t("Madeline sube una montaña. Morirás mucho, volverás al instante y merecerá la pena.", "Madeline climbs a mountain. You will die a lot, come back instantly, and it will be worth it.") },
  { id: "cuphead", title: "Cuphead", platform: "pc", year: 2017, developer: "Studio MDHR", genres: ["Acción", "Indie"], hours: 8, ...steamArt(268910),
    description: t("Jefes finales uno tras otro, animados a mano como un dibujo de los años treinta.", "One boss after another, hand-animated like a cartoon from the thirties.") },
  { id: "cyberpunk", title: "Cyberpunk 2077", platform: "pc", year: 2020, developer: "CD PROJEKT RED", genres: ["Rol"], hours: 49, ...steamArt(1091500),
    description: t("Night City, un implante robado y una leyenda del rock que no se calla dentro de tu cabeza.", "Night City, a stolen implant and a rock legend who won't shut up inside your head.") },
  { id: "outer-wilds", title: "Outer Wilds", platform: "epic", year: 2019, developer: "Mobius Digital", genres: ["Acción", "Aventura"], hours: 22, ...steamArt(753640),
    description: t("Un sistema solar que explota cada 22 minutos y todo el tiempo del mundo para entender por qué.", "A solar system that explodes every 22 minutes, and all the time in the world to work out why.") },
  { id: "disco-elysium", title: "Disco Elysium", platform: "epic", year: 2019, developer: "ZA/UM", genres: ["Rol"], hours: 0, ...steamArt(632470),
    description: t("Un detective sin memoria, un cadáver y veinticuatro voces opinando a la vez.", "A detective with no memory, a corpse and twenty-four voices with an opinion.") },
  { id: "wind-waker", title: "The Legend of Zelda: The Wind Waker", platform: "gamecube", emulator: "dolphin", year: 2002, developer: "Nintendo", genres: ["Aventura"], hours: 27, ...box(GC, "Legend of Zelda, The - The Wind Waker (USA, Canada)"),
    description: t("Link cambia el caballo por un barco que habla y un mar lleno de islas.", "Link swaps his horse for a talking boat and a sea full of islands."),
    controls: [["W A S D", t("Stick izquierdo · Navegar", "Stick izquierdo · Sail")], ["X", t("A · Acción", "A · Action")], ["Z", t("B · Espada", "B · Sword")], ["Enter", "Start"]] },
  { id: "melee", title: "Super Smash Bros. Melee", platform: "gamecube", emulator: "dolphin", year: 2001, developer: "HAL Laboratory", genres: ["Lucha"], hours: 95, ...box(GC, "Super Smash Bros. Melee (USA) (En,Ja)"),
    description: t("La fiesta que se volvió deporte. Más de veinte años después aún se juega en torneos.", "The party game that became a sport. More than twenty years later it is still played in tournaments.") },
  { id: "sunshine", title: "Super Mario Sunshine", platform: "gamecube", emulator: "dolphin", year: 2002, developer: "Nintendo", genres: ["Plataformas"], hours: 14, ...box(GC, "Super Mario Sunshine (USA, Canada)"),
    description: t("Mario se va de vacaciones y termina limpiando la isla con una mochila de agua.", "Mario goes on vacation and ends up cleaning the island with a water pack.") },
  { id: "metroid-prime", title: "Metroid Prime", platform: "gamecube", emulator: "dolphin", year: 2002, developer: "Retro Studios", genres: ["Acción", "Aventura"], hours: 0, ...box(GC, "Metroid Prime (USA)"),
    description: t("Samus, en primera persona y sola, explorando un planeta envenenado.", "Samus, in first person and alone, exploring a poisoned planet.") },
  { id: "botw", title: "The Legend of Zelda: Breath of the Wild", platform: "switch", emulator: "ryujinx", year: 2017, developer: "Nintendo", genres: ["Acción", "Aventura"], hours: 131, ...nintendo(`${BOX}PS_NSwitch_TheLegendOfZeldaBreathOfTheWild_PEGI_image500w.jpg`, `${WIDE}wiiu_14/SI_WiiU_TheLegendOfZeldaBreathOfTheWild.jpg`),
    description: t("Si lo ves, puedes llegar. Hyrule entero abierto desde el primer minuto.", "If you can see it, you can get there. All of Hyrule, open from the first minute.") },
  { id: "odyssey", title: "Super Mario Odyssey", platform: "switch", emulator: "ryujinx", year: 2017, developer: "Nintendo", genres: ["Aventura", "Plataformas"], hours: 33, ...nintendo(`${BOX}PS_NSwitch_SuperMarioOdyssey_PEGI_image500w.jpg`, `${WIDE}nintendo_switch_4/H2x1_NSwitch_SuperMarioOdyssey.jpg`),
    description: t("Una gorra que convierte a Mario en rana, en bala o en tiranosaurio.", "A cap that turns Mario into a frog, a bullet or a tyrannosaurus.") },
  { id: "mario-kart-8", title: "Mario Kart 8 Deluxe", platform: "switch", emulator: "ryujinx", year: 2017, developer: "Nintendo", genres: ["Carreras"], hours: 44, ...nintendo(`${BOX}PS_NSwitch_MarioKart8Deluxe_PEGI_image500w.jpg`, `${WIDE}nintendo_switch_4/H2x1_NSwitch_MarioKart8Deluxe.jpg`),
    description: t("La forma más rápida de perder amigos: un caparazón azul en la última curva.", "The fastest way to lose friends: a blue shell on the last corner.") },
  { id: "nsmb", title: "New Super Mario Bros.", platform: "nds", emulator: "melonds", year: 2006, developer: "Nintendo", genres: ["Plataformas"], hours: 9, ...box(DS, "New Super Mario Bros. (Europe) (En,Fr,De,Es,It)"),
    description: t("Mario volvió al 2D, y con un champiñón que lo hace más grande que la pantalla.", "Mario went back to 2D, with a mushroom that makes him bigger than the screen.") },
  { id: "heartgold", title: "Pokémon HeartGold", platform: "nds", emulator: "melonds", year: 2009, developer: "Game Freak", genres: ["Rol"], hours: 68, ...box(DS, "Pokemon - HeartGold Version (USA)"),
    description: t("Johto y Kanto en un solo cartucho, con tu Pokémon caminando detrás de ti.", "Johto and Kanto on a single cartridge, with your Pokémon walking behind you.") },
  { id: "mgs", title: "Metal Gear Solid", platform: "ps1", emulator: "duckstation", year: 1998, developer: "Konami", genres: ["Acción", "Sigilo"], hours: 16, ...box(PS1, "Metal Gear Solid (USA) (Disc 1)"),
    description: t("Snake, una caja de cartón y un villano que lee tu tarjeta de memoria.", "Snake, a cardboard box and a villain who reads your memory card.") },
  { id: "ff7", title: "Final Fantasy VII", platform: "ps1", emulator: "duckstation", year: 1997, developer: "Square", genres: ["Rol"], hours: 52, ...steamArt(39140), cover: box(PS1, "Final Fantasy VII (USA) (Disc 1)").cover,
    description: t("Cloud, Midgar y una de las historias que llevaron los juegos de rol a todas las casas.", "Cloud, Midgar and one of the stories that brought role-playing games into every home.") },
  { id: "colossus", title: "Shadow of the Colossus", platform: "ps2", emulator: "pcsx2", year: 2005, developer: "Team Ico", genres: ["Aventura"], hours: 12, ...box(PS2, "Shadow of the Colossus (USA)"),
    description: t("Dieciséis gigantes, un caballo y la duda de si estás haciendo lo correcto.", "Sixteen giants, a horse and the doubt of whether you are doing the right thing.") },
  { id: "okami", title: "Okami", platform: "ps2", emulator: "pcsx2", year: 2006, developer: "Clover Studio", genres: ["Aventura"], hours: 0, ...steamArt(587620),
    description: t("Eres una diosa loba y el mundo es un cuadro que puedes terminar tú con un pincel.", "You are a wolf goddess, and the world is a painting you can finish with a brush.") },
];

export const HOURS = Object.fromEntries(list.map((g) => [g.id, g.hours ?? 0]));
export const GAMES: Game[] = list.map(({ emulator, hours: _, controls = [], ...game }) => ({
  ...game,
  tags: [],
  screenshots: [],
  launch: [{ label: t("Jugar", "Play"), emulator: emulator ?? null, problem: null }],
  controls,
  customInfo: false,
  edited: false,
}));

/** Los que «encuentra» la búsqueda del demo. */
export const FOUND: { game: Game; place: string }[] = [
  { place: "Steam", game: entry("vampire", "Vampire Survivors", "steam", 2022, "poncle", ["Acción", "Indie"], t("Tú solo te mueves. Las armas, los murciélagos y el caos van por su cuenta.", "All you do is move. The weapons, the bats and the chaos take care of themselves."), steamArt(1794680)) },
  { place: t("D:\\Juegos\\Raft", "D:\\Games\\Raft"), game: entry("raft", "Raft", "pc", 2022, "Redbeet Interactive", ["Aventura", "Indie", "Simuladores"], t("Una balsa de cuatro tablas, un gancho y un tiburón con hambre.", "A raft made of four planks, a hook and a hungry shark."), steamArt(648800)) },
  { place: "D:\\ROMs\\GameCube", game: entry("re4", "Resident Evil 4", "gamecube", 2005, "Capcom", ["Acción", "Terror"], t("Leon llega a un pueblo donde nadie se alegra de verlo.", "Leon arrives at a village where nobody is happy to see him."), box(GC, "Resident Evil 4 (Europe)"), "dolphin") },
  { place: "D:\\ROMs\\DS", game: entry("mkds", "Mario Kart DS", "nds", 2005, "Nintendo", ["Carreras"], t("El Mario Kart que cabía en el bolsillo y se jugaba en el recreo.", "The Mario Kart that fit in your pocket and was played at recess."), box(DS, "Mario Kart DS (Europe) (En,Fr,De,Es,It)"), "melonds") },
];
function entry(id: string, title: string, platform: string, year: number, developer: string, genres: string[], description: string, art: Pick<Game, "cover" | "hero" | "logo">, emulator: string | null = null): Game {
  return { id, title, platform, year, developer, genres, description, ...art, tags: [], screenshots: [], launch: [{ label: t("Jugar", "Play"), emulator, problem: null }], controls: [], customInfo: false, edited: false };
}

const wish = (steamApp: number, title: string, year: number, developer: string, genres: string[], description: string): Wish => {
  const { cover, hero } = steamArt(steamApp);
  return { id: String(steamApp), added: 0, title, source: "steam", steamApp, meta: { year, developer, genres, description, cover, hero } };
};
export const WISHES: Wish[] = [
  wish(1030300, "Hollow Knight: Silksong", 2025, "Team Cherry", ["Acción", "Aventura", "Indie"], t("Hornet toma el relevo en un reino nuevo, más rápido y más vertical.", "Hornet takes over in a new kingdom, faster and more vertical.")),
  wish(1903340, "Clair Obscur: Expedition 33", 2025, "Sandfall Interactive", ["Acción", "Rol"], t("Cada año, la Pintora escribe un número y todos los de esa edad desaparecen. Ahora toca el 33.", "Every year the Paintress writes a number and everyone of that age vanishes. Now it is 33.")),
  wish(1145350, "Hades II", 2025, "Supergiant Games", ["Acción", "Indie", "Rol"], t("Melínoe, bruja y princesa del inframundo, contra el mismísimo Tiempo.", "Melinoë, witch and princess of the underworld, against Time itself.")),
  wish(1086940, "Baldur's Gate 3", 2023, "Larian Studios", ["Aventura", "Rol", "Estrategia"], t("Rol de mesa con consecuencias: casi todo lo que se te ocurre, funciona.", "Tabletop role-playing with consequences: almost anything you think of works.")),
  wish(2050650, "Resident Evil 4", 2023, "Capcom", ["Acción", "Aventura"], t("El clásico, rehecho desde cero, con el mismo pueblo y peores modales.", "The classic, rebuilt from scratch, with the same village and worse manners.")),
  wish(814380, "Sekiro: Shadows Die Twice", 2019, "FromSoftware", ["Acción", "Aventura"], t("Una katana, un brazo prostético y la lección de no retroceder nunca.", "A katana, a prosthetic arm and the lesson of never backing down.")),
];
