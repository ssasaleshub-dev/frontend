/**
 * The loader shows the same pictures as the start screen in index.html.
 * They are taken from there, so the app does not carry (and read) them twice.
 */
const pictures =
  typeof document === 'undefined'
    ? []
    : Array.from(document.querySelectorAll<HTMLImageElement>('#ssa-initial-splash img')).map((img) => img.src);

export const LOADER_ASSETS = {
  tile: pictures[0],
  parts: pictures.slice(1),
};
