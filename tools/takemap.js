// 페인트볼 파티의 민사고 맵(kmla)을 숨바꼭질용으로 옮겨 옴: node tools/takemap.js [페인트볼 폴더]
// 건물 모양은 그대로 두고, 팀 · 거점처럼 숨바꼭질에 없는 것만 뺌. 결과: public/map.json
'use strict';
const fs = require('fs'), path = require('path');
const from = process.argv[2] || path.join(__dirname, '..', '..', 'Paintball-party');
const m = JSON.parse(fs.readFileSync(path.join(from, 'public', 'maps.json'), 'utf8')).kmla;
for (const k of ['spawns', 'site', 'flags', 'rpgAt', 'river', 'decks', 'sym']) delete m[k];
const NAME = { '레드 시작 · 남쪽 날개채': '충무관 남쪽 날개채', '블루 시작 · 다산관 교실': '다산관 교실', '벽화 복도': '다산관 벽화 복도', '소강당': '다산관 소강당', '만경도서관': '충무관 만경도서관', '현금인출기 앞': '충무관 현금인출기 앞', '우편함': '충무관 우편함', '보건실 앞': '다산관 보건실 앞', '보건실 앞 복도': '다산관 보건실 앞 복도', '분리수거장': '다산관 분리수거장', '과학 연구실': '다산관 과학 연구실', '고래 문 실험실': '다산관 고래 문 실험실', '로비 위 천막': '충무관 2층 홀', 'D113 족자방': '다산관 D113 족자방' };
for (const r of m.rooms) r[0] = NAME[r[0]] || r[0];
fs.writeFileSync(path.join(__dirname, '..', 'public', 'map.json'), JSON.stringify(m));
console.log('상자', m.boxes.length, '방', m.rooms.length, (fs.statSync(path.join(__dirname, '..', 'public', 'map.json')).size / 1024 | 0) + 'KB');
