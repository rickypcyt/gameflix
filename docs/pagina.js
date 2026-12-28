// La estantería de la portada se mueve como la app: ratón, flechas o mando.
const covers = [...document.querySelectorAll(".shelf button")];
const stage = document.querySelector(".stage");
let current = 0;

function show(index) {
  current = (index + covers.length) % covers.length;
  covers.forEach((cover, i) => cover.setAttribute("aria-pressed", i === current));
  const name = covers[current].dataset.game;
  let image = stage.querySelector(`[data-bg="${name}"]`);
  if (!image) {
    image = new Image();
    image.alt = "";
    image.dataset.bg = name;
    image.src = `img/fondo-${name}.webp`;
    stage.append(image);
  }
  // Se espera a que cargue para no pasar por negro.
  image.decode().catch(() => {}).then(() => {
    if (covers[current].dataset.game !== name) return;
    stage.querySelectorAll("img").forEach((other) => other.classList.toggle("on", other === image));
  });
}

covers.forEach((cover, i) => cover.addEventListener("click", () => show(i)));

const atTop = () => scrollY < innerHeight * 0.6;
addEventListener("keydown", (event) => {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!step || !atTop() || event.ctrlKey || event.altKey || event.metaKey) return;
  event.preventDefault();
  show(current + step);
  if (covers.includes(document.activeElement)) covers[current].focus();
});

let held = 0;
function readPad() {
  const pads = [...navigator.getGamepads()].filter(Boolean);
  if (!pads.length) return;
  const step = pads.reduce((found, pad) => {
    const x = pad.axes[0] ?? 0;
    return found || (pad.buttons[14]?.pressed || x < -0.55 ? -1 : pad.buttons[15]?.pressed || x > 0.55 ? 1 : 0);
  }, 0);
  if (step && step !== held && atTop()) show(current + step);
  held = step;
  requestAnimationFrame(readPad);
}
addEventListener("gamepadconnected", () => {
  if (navigator.getGamepads().filter(Boolean).length === 1) requestAnimationFrame(readPad);
});
