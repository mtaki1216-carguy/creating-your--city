import { Zone } from "../sim/world";
import { FACILITY_DEFS, ZONE_DEFS, type FacilityKind } from "../sim/buildings";
import { ROAD_TYPES, type RoadTypeId } from "../sim/roads";

export type Tool =
  | { kind: "road"; road: RoadTypeId }
  | { kind: "zone"; zone: Exclude<Zone, 0> }
  | { kind: "facility"; facility: FacilityKind }
  | { kind: "fell" }
  | { kind: "bulldoze" };

export interface ToolEntry {
  id: string;
  label: string;
  group: string;
  tool: Tool;
}

const facility = (k: FacilityKind): ToolEntry => ({
  id: k,
  label: FACILITY_DEFS[k].name,
  group: "施設",
  tool: { kind: "facility", facility: k },
});

/** ツールバーに並ぶ順 */
export const TOOLS: ToolEntry[] = [
  { id: "road", label: ROAD_TYPES.two1.name, group: "道路", tool: { kind: "road", road: "two1" } },
  { id: "res", label: ZONE_DEFS[Zone.Residential].name, group: "区画", tool: { kind: "zone", zone: Zone.Residential } },
  { id: "com", label: ZONE_DEFS[Zone.Commercial].name, group: "区画", tool: { kind: "zone", zone: Zone.Commercial } },
  { id: "ind", label: ZONE_DEFS[Zone.Industrial].name, group: "区画", tool: { kind: "zone", zone: Zone.Industrial } },
  facility("powerCoal"),
  facility("powerWind"),
  facility("waterTower"),
  facility("park"),
  facility("police"),
  facility("fire"),
  { id: "fell", label: "伐採", group: "整地", tool: { kind: "fell" } },
  { id: "bulldoze", label: "撤去", group: "整地", tool: { kind: "bulldoze" } },
];
