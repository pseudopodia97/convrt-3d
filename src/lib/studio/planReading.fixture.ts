import type { PlanReading } from "./planReading";

const room = (name: string, type: PlanReading["rooms"][number]["type"], corners: [number, number][], acrossM: number | null = null, downM: number | null = null) => ({
  name, type, corners: corners.map(([x, y]) => ({ x, y })), acrossM, downM,
});
const wall = (x1: number, y1: number, x2: number, y2: number, thickness = 11) => ({ x1, y1, x2, y2, thickness });
const opening = (kind: "DOOR" | "WINDOW", x1: number, y1: number, x2: number, y2: number, isMainEntrance = false) => ({ kind, x1, y1, x2, y2, isMainEntrance });

/** A two-bedroom house, 728 x 976 pixels, read by hand from a rendered plan and as uneven as a real reading. */
export const HOUSE_IMAGE = { width: 728, height: 976 };
export const HOUSE: PlanReading = {
  isFloorPlan: true,
  name: "TWO BEDROOM HOUSE",
  bedrooms: 2,
  walls: [
    wall(100, 77, 426, 78), wall(100, 77, 99, 267), wall(229, 77, 228, 266), wall(425, 78, 426, 235), wall(99, 267, 228, 266),
    wall(392, 235, 615, 234), wall(393, 235, 392, 462), wall(198, 266, 198, 461), wall(615, 235, 616, 555), wall(76, 462, 299, 461),
    wall(392, 464, 432, 465), wall(493, 464, 615, 465), wall(76, 462, 77, 772), wall(299, 462, 300, 820), wall(76, 681, 205, 680), wall(205, 681, 206, 772),
    wall(76, 772, 299, 773), wall(493, 465, 493, 555), wall(392, 465, 392, 555), wall(392, 555, 686, 556), wall(686, 555, 685, 680),
    wall(597, 680, 685, 681), wall(597, 680, 597, 895), wall(380, 895, 597, 894), wall(380, 820, 381, 895), wall(300, 820, 380, 821),
  ],
  openings: [
    opening("DOOR", 170, 77, 222, 77), opening("DOOR", 228, 120, 228, 178), opening("WINDOW", 298, 77, 400, 77), opening("WINDOW", 425, 100, 425, 215),
    opening("WINDOW", 110, 77, 155, 77), opening("DOOR", 392, 412, 392, 458), opening("DOOR", 243, 462, 290, 462), opening("WINDOW", 90, 462, 190, 462),
    opening("WINDOW", 198, 290, 198, 425), opening("WINDOW", 553, 235, 607, 235), opening("WINDOW", 615, 290, 615, 405), opening("DOOR", 493, 475, 493, 512),
    opening("WINDOW", 615, 480, 615, 512), opening("DOOR", 205, 690, 205, 722), opening("WINDOW", 76, 690, 76, 740), opening("WINDOW", 76, 628, 76, 672),
    opening("WINDOW", 208, 772, 262, 772), opening("WINDOW", 685, 566, 685, 670), opening("WINDOW", 597, 735, 597, 850), opening("WINDOW", 410, 895, 540, 895),
    opening("DOOR", 316, 820, 372, 820, true),
  ],
  rooms: [
    room("W/KITCHEN", "KITCHEN", [[100, 77], [228, 77], [228, 266], [100, 266]], 2, 3),
    room("KITCHEN", "KITCHEN", [[228, 77], [425, 77], [425, 235], [392, 235], [392, 266], [228, 266]], 3.15, 3.23),
    room("DINING", "DINING", [[198, 266], [392, 266], [392, 462], [198, 462]], 3.1, 3.15),
    room("MASTER BEDROOM", "BEDROOM", [[392, 235], [615, 235], [615, 465], [493, 465], [493, 555], [392, 555]], 3.6, null),
    room("TOILET", "BATHROOM", [[493, 465], [615, 465], [615, 555], [493, 555]], 1.92, 1.4),
    room("BEDROOM", "BEDROOM", [[76, 462], [299, 462], [299, 772], [205, 772], [205, 681], [76, 681]], 3.6, null),
    room("TOILET", "BATHROOM", [[76, 681], [205, 681], [205, 772], [76, 772]], 2, 1.4),
    room("LIVING ROOM", "LIVING", [[299, 462], [392, 462], [392, 555], [685, 555], [685, 680], [597, 680], [597, 895], [380, 895], [380, 820], [299, 820]]),
    room("SIT OUT", "BALCONY", [[180, 820], [380, 820], [380, 895], [180, 895]], 3.3, 1.3),
    room("COURTYARD", "BALCONY", [[99, 267], [198, 267], [198, 462], [99, 462]]),
  ],
  guessedWidthM: 11,
  leftOut: ["Staircase"],
};
