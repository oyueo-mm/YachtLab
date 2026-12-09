import type { SceneFactory } from "../core";
import { DeepScene } from "./deep";
import { ZenScene } from "./zen";
import { SakuraScene } from "./sakura";
import { MeadowScene } from "./meadow";
import { InkScene } from "./ink";

export type NextBoard = { id: string; name: string; note: string; factory: SceneFactory };
/** The boards of the next-generation lab, in the order the owner listed them. */
export const NEXT_BOARDS: NextBoard[] = [
  { id: "board.deep_sea", name: "심해", note: "수면 굴절·분산, 파문이 모이는 곳의 빛무늬, 해류를 타는 플랑크톤", factory: () => new DeepScene() },
  { id: "board.zen_garden", name: "가산수 정원", note: "모래 높이장: 주사위가 파낸 구덩이·밀려난 둑이 흘러내리고, 갈퀴 무늬가 서서히 되살아나요", factory: () => new ZenScene() },
  { id: "board.sakura", name: "벚꽃길", note: "바람장 위를 구르며 떨어지는 꽃잎: 뒤집히는 낙하, 소용돌이에 따른 회전, 바닥의 그림자, 바람에 다시 떠오르는 꽃잎", factory: () => new SakuraScene() },
  { id: "board.meadow", name: "초원", note: "풀잎 하나하나를 GPU 인스턴싱으로 그려요: 바람 물결, 주사위 아래에서 눕는 풀, 집어 올리면 되튀며 일어나요", factory: () => new MeadowScene() },
  { id: "board.ink_landscape", name: "수묵 산수", note: "젖은 종이 위로 번지는 먹: 섬유 방향에 따라 가장자리가 갈라지고, 마르면 멈추고, 천천히 옅어져요", factory: () => new InkScene() },
];
