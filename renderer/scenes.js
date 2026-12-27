// 곡별 전용 장면: 곡당 딱 한 번, 클라이맥스에서. 소리를 들을 수 없어 가사 흐름으로 잡은 시각이라 사용자 의견으로 고친다.
// at: 시작 시각(초) 무렵에 시작하는 가사 줄에서 나온다. until: 이 시각(초) 이후 첫 줄의 마지막 단어에서 터진다(cliff 전용).
const SCENES = [
  { title: ['more', '더'], at: 230, until: 239, kind: 'cliff' },            // 3:50 벼랑 → 3:59 줄 끝의 "더"
  { title: ['gone'], at: 139, kind: 'vortex' },                              // 2:19 소용돌이로 감겼다 풀려난다
  { title: ['jealousyvalhalla'], at: 118, kind: 'crawl' },                   // 1:58 도마뱀처럼 기어간다
  { title: ['4 seasons', 'four seasons', '사계'], at: 153, kind: 'bloom' },                // 2:33 꽃이 피고 꽃잎이 진다
  { title: ['flight', 'bihaeng', '비행'], at: 113, kind: 'rise' },            // 1:53 대형을 지어 날아오른다
  { title: ['gentleman', '젠틀맨'], at: 115, kind: 'flame' },                 // 1:55 아래에서 불길처럼 솟는다
  { title: ['pokerface', '포커페이스'], at: 163, kind: 'twoface' },            // 2:43 좌우가 맞바뀐다
  { title: ['surf'], artist: 'mac miller', at: 194, kind: 'surf' },
  { title: ['see you again (feat. kali uchis)', 'see you again'], artist: 'tyler', at: 137, kind: 'bloom' },
  { title: ['earrings'], artist: 'malcolm todd', at: 73, kind: 'pendulum' },
  { title: ['shut up my moms calling'], artist: 'hotel ugly', at: 108, kind: 'call' },
  { title: ['polo'], at: 181, kind: 'diamond' },
];
