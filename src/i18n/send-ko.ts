/** Sender-side notices of the preset chat / emote bar (SOCIAL-LATENCY-1, D-800). Spread into `ko` in messages.ts. */
export const sendKo = {
  "social.send.wait": "{n}초 뒤에 보낼 수 있어요.",
  "social.send.tooFast": "너무 빨라요. {n}초 뒤에 다시 보내 주세요.",
  "social.send.refused": "보낼 수 없는 메시지예요.",
  "social.send.offline": "연결이 끊겨 보내지 못했어요. 다시 연결되면 보내 주세요.",
  "social.send.lost": "보내지 못했어요. 연결을 확인하고 다시 보내 주세요.",
  "social.send.reconnected": "연결이 바뀌어 보내지 못한 메시지가 있어요.",
} as const;
