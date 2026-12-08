// Photoreal Solar System bodies (real maps, atmosphere scattering, clouds, rings). Stub: Render upgrader fills this in.
// Contract used by main.js:
//   hasRealMap(id) -> boolean
//   upgradeBody(o, ctx) -> void. o has o.g (THREE.Group, unit sphere = body radius), o.mesh (unit-sphere Mesh), o.id.
//     ctx = { THREE, renderer, maxAniso, mobile, light }. May replace o.mesh.material, add children to o.g,
//     and set o.onFrame = (dt, o, ctx2) => {} where ctx2 = { cam, light, D, app_ } (app_ = apparent radius in px).
export const hasRealMap = () => false;
export function upgradeBody() {}
