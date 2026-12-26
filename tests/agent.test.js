// AI 응답을 흉내 내 /api/agent 전체 경로를 확인한다 (실제 Claude·공공 API 는 호출하지 않음)
import test from 'node:test'
import assert from 'node:assert/strict'
import { MockLanguageModelV4 } from 'ai/test'

process.env.DATA_GO_KR_KEY ??= 'test'
const museum = { contentid: '14', title: '본태박물관', contenttypeid: '14', addr1: '제주특별자치도 서귀포시 안덕면', mapx: '126.39', mapy: '33.30' }
let replies = []
globalThis.fetch = async (input) => {
  const url = String(input?.url ?? input)
  if (url.includes('KorService2')) return Response.json({ response: { header: { resultCode: '0000' }, body: { items: { item: [museum] } } } })
  return new Response('{}', { status: 500 })
}
// 문자열 모델 이름은 기본 제공자를 거친다. 여기서만 모의 모델로 바꿔 끼운다
const usage = { inputTokens: { total: 1 }, outputTokens: { total: 1 } }
const model = new MockLanguageModelV4({
  doGenerate: async () => {
    const r = replies.shift()
    if (r instanceof Error) throw r
    return { ...r, usage, warnings: [] }
  },
})
globalThis.AI_SDK_DEFAULT_PROVIDER = { specificationVersion: 'v4', languageModel: () => model }
const { default: handler } = await import('../api/agent.js')

const search = { finishReason: { unified: 'tool-calls' }, content: [{ type: 'tool-call', toolCallId: 't1', toolName: 'search_tour_places', input: JSON.stringify({ keyword: '박물관', contentTypeId: '14' }) }] }
const say = (v) => ({ finishReason: { unified: 'stop' }, content: [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v) }] })
let n = 0
async function run(answer) {
  replies = answer instanceof Error ? [answer] : [search, say(answer)]
  const out = {}
  const res = { status(c) { out.status = c; return this }, json(b) { out.body = b; return this }, setHeader() {} }
  await handler({ method: 'POST', headers: { 'x-forwarded-for': `10.0.0.${++n}` }, body: { preferences: { purpose: '스트레스 해소', companion: '혼자', place: '서귀포시', env: '실내 중심', hours: 4, note: '' } } }, res)
  return out
}

test('실재 장소는 확인 표시, 지어낸 장소는 확인 필요로 내보낸다', async () => {
  const { status, body } = await run({ summary: '쉬어 가요.', stops: [{ name: '본태박물관', minutes: 60, reason: '조용해요. 전화 064-123-4567 이에요.' }, { name: '제주 블루문 스파 리조트', minutes: 60, reason: '좋아요.' }], conditions: '', notes: '' })
  assert.equal(status, 200); assert.equal(body.mode, 'ai')
  assert.deepEqual(body.course.stops.map((s) => s.verified), [true, false])
  assert.doesNotMatch(JSON.stringify(body), /064-123-4567/)
})
test('지어낸 장소뿐이면 기본 추천으로 넘어간다', async () => {
  const { status, body } = await run({ summary: '요약', stops: [{ name: '제주 블루문 스파 리조트', minutes: 60, reason: '좋아요.' }] })
  assert.equal(status, 200); assert.equal(body.mode, 'rules')
  assert.doesNotMatch(JSON.stringify(body.course), /블루문/)
})
test('형식이 깨진 답의 원문은 내보내지 않는다', async () => {
  const { status, body } = await run('제주 블루문 스파 리조트를 추천해요')
  assert.equal(status, 200); assert.equal(body.mode, 'rules')
  assert.doesNotMatch(JSON.stringify(body), /블루문/)
})
test('모델 호출이 실패하면 기본 추천으로 넘어가고 오류 원문은 내보내지 않는다', async () => {
  const { status, body } = await run(new Error('insufficient credits secret-detail'))
  assert.equal(status, 200); assert.equal(body.mode, 'rules'); assert.equal(body.aiUnavailable, true)
  assert.doesNotMatch(JSON.stringify(body), /secret-detail/)
})
