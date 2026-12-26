import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanText, findKnown, mentionsUnknown, verifyCourse } from '../server/verifyCourse.js'
import { isCafe } from '../server/placeGuide.js'

const known = [
  { name: '제주', lat: '33.5', lng: '126.5', source: 'tour' },
  { name: '5.16 도로숲터널', lat: '33.31', lng: '126.63', addr: '서귀포시', id: '1', type: '12', source: 'tour' },
  { name: '본태박물관', lat: '33.30', lng: '126.39', id: '2', type: '14', source: 'tour' },
]
const course = (stops, over = {}) => ({ summary: '요약', stops, conditions: '', notes: '', ...over })

test('이름이 일부만 겹치는 가짜 장소는 확인된 것으로 표시하지 않는다', () => {
  for (const name of ['제주 블루문 스파 리조트', '본태박물관 VIP 스파', '숲', '박물관']) assert.equal(findKnown(name, known), null, name)
})
test('빈 이름은 통과하지 못한다', () => {
  assert.equal(findKnown('', known), null)
  assert.equal(verifyCourse(course([{ name: '' }, { name: ' ' }, null]), known, 4).stops.length, 0)
})
test('띄어쓰기와 괄호 설명만 다르면 같은 장소이고 원본 이름을 쓴다', () => {
  assert.equal(findKnown('5.16도로 숲터널', known).id, '1')
  const s = verifyCourse(course([{ name: '본태 박물관(서귀포)', minutes: 60 }]), known, 4).stops[0]
  assert.equal(s.name, '본태박물관'); assert.equal(s.verified, true); assert.equal(s.lat, 33.3)
})
test('괄호 설명이 다른 장소가 여럿이면 확정하지 않는다', () => {
  const k = [{ name: '숲길(제주)' }, { name: '숲길(서귀포)' }]
  assert.equal(findKnown('숲길', k), null)
  assert.equal(findKnown('숲길(서귀포)', k), k[1])
})
test('확인되지 않은 장소에는 좌표를 붙이지 않는다', () => {
  const s = verifyCourse(course([{ name: '제주 블루문 스파', minutes: 60, lat: 33.1, lng: 126.1, verified: true }]), known, 4).stops[0]
  assert.equal(s.verified, false); assert.equal(s.lat, null); assert.equal(s.addr, null)
})
test('고른 시간을 넘기지 않고 같은 장소를 두 번 넣지 않는다', () => {
  const { stops } = verifyCourse(course([{ name: '본태박물관', minutes: 90 }, { name: '본태박물관', minutes: 10 }, { name: '5.16 도로숲터널', minutes: 90 }]), known, 2)
  assert.deepEqual(stops.map((s) => s.minutes), [90])
})
test('전화번호·영업시간·의료 단정은 빼고 거절 문장과 날씨는 남긴다', () => {
  assert.equal(cleanText('조용해요. 문의는 064-123-4567 이에요.'), '조용해요.')
  assert.equal(cleanText('영업시간은 오전 9시부터예요. 숲이 좋아요.'), '숲이 좋아요.')
  assert.equal(cleanText('10:00~18:00 에 열어요.'), '')
  assert.equal(cleanText('불면증이 치료돼요. 쉬기 좋아요.'), '쉬기 좋아요.')
  assert.equal(cleanText('치료 효과는 보장하지 않아요.'), '치료 효과는 보장하지 않아요.')
  assert.equal(cleanText('기온 2℃, 강수확률 60%예요.'), '기온 2℃, 강수확률 60%예요.')
  assert.equal(cleanText('운영시간은 방문 전 확인이 필요해요.'), '운영시간은 방문 전 확인이 필요해요.')
})
test('카페는 새 분류체계로도 구분한다', () => {
  assert.equal(isCafe({ lclsSystm2: 'FD05' }), true)
  assert.equal(isCafe({ lclsSystm3: 'FD050100', cat3: '' }), true)
  assert.equal(isCafe({ cat3: 'A05020900' }), true)
  assert.equal(isCafe({ lclsSystm2: 'FD01', lclsSystm3: 'FD010100', cat3: '' }), false)
})
test('요약·이유·안내에 섞인 확인되지 않은 장소 문장은 뺀다', () => {
  const c = verifyCourse(course([
    { name: '본태박물관', minutes: 60, reason: '조용한 박물관이에요. 근처 블루문 스파도 좋아요.' },
    { name: '블루문 스파', minutes: 60, reason: '쉬기 좋아요.' },
  ], { summary: '본태박물관과 블루문 스파를 잇는 코스예요.', conditions: '흐리지만 비는 없어요.', notes: '제주별빛리조트도 들러 보세요. 휴무일은 확인이 필요해요.' }), known, 4)
  assert.equal(c.summary, '휴식 선호에 맞춘 제주 코스예요.')
  assert.equal(c.stops[0].reason, '조용한 박물관이에요.')
  assert.equal(c.stops[1].reason, '쉬기 좋아요.')
  assert.equal(c.conditions, '흐리지만 비는 없어요.')
  assert.equal(c.notes, '휴무일은 확인이 필요해요.')
})
test('확인된 장소와 일반적인 설명은 지우지 않는다', () => {
  for (const s of ['본태박물관에서 천천히 쉬어 가요.', '본태 박물관은 실내예요.', '비가 와서 실내 박물관 위주로 골랐어요.', '조용한 해변을 걷고 가까운 식당에서 쉬어요.', '5.16 도로숲터널의 숲길이 좋아요.'])
    assert.equal(mentionsUnknown(s, known), false, s)
})
