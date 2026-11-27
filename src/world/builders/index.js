// The builder registry: PlaceDef.builder → module with build(def, kit, rng) → PlaceView.
// Each entry starts as the stub room; P4–P6 replace the bodies of their own builder files, not this map.
import * as stub from './stub.js';
import * as cell from './cell.js';
import * as well from './well.js';
import * as corridor from './corridor.js';
import * as hall from './hall.js';
import * as station from './station.js';
import * as works from './works.js';
import * as plaza from './plaza.js';
import * as terraces from './terraces.js';
import * as sump from './sump.js';
import * as overlook from './overlook.js';
import * as upperside from './upperside.js';

export const BUILDERS = {
  stub: stub.build,
  cell: cell.build,
  well: well.build,
  corridor: corridor.build,
  hall: hall.build,
  station: station.build,
  works: works.build,
  plaza: plaza.build,
  terraces: terraces.build,
  sump: sump.build,
  overlook: overlook.build,
  upperside: upperside.build,
};
