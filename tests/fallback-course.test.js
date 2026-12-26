// 기본 추천(규칙 기반)의 실내 경로 회귀 테스트 — 외부 API 는 모두 가짜 응답으로 대신한다
import test, { beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { buildFallbackCourse } from '../server/fallbackCourse.js'
import { searchTour } from '../server/tour.js'

const realFetch = globalThis.fetch
const realKey = process.env.DATA_GO_KR_KEY
let calls, regional, nearby

const place = (id, title, type, lat = 33.5, lng = 126.53, addr = '제주특별자치도 제주시 테스트로 1') =>
  ({ contentid: id, title, contenttypeid: type, addr1: addr, mapy: String(lat), mapx: String(lng) })
const tourBody = (item) => JSON.stringify({ response: { header: { resultCode: '0000' }, body: { items: item.length ? { item } : '' } } })
const HERITAGE = '<result><item><ccbaMnm1>제주 관덕정</ccbaMnm1><ccmaName>보물</ccmaName><ccsiName>제주시</ccsiName><latitude>33.5133</latitude><longitude>126.5214</longitude></item></result>'

beforeEach(() => {
  process.env.DATA_GO_KR_KEY = 'test'
  calls = []
  regional = {}   // contentTypeId → 지역·키워드 조회 결과
  nearby = {}     // contentTypeId → 좌표 기반 조회 결과
  globalThis.fetch = async (input) => {
    const url = new URL(String(input))
    calls.push(url)
    if (url.pathname.includes('/KorService2/')) {
      const src = url.pathname.endsWith('locationBasedList2') ? nearby : regional
      return new Response(tourBody(src[url.searchParams.get('contentTypeId')] ?? []))
    }
    if (url.hostname === 'www.khs.go.kr') return new Response(HERITAGE)
    return new Response('{}', { status: 500 })   // 날씨·대기질 장애 상황
  }
})
afterEach(() => {
  globalThis.fetch = realFetch
  if (realKey === undefined) delete process.env.DATA_GO_KR_KEY
  else process.env.DATA_GO_KR_KEY = realKey
})

const prefs = (over = {}) => ({ purpose: '스트레스 해소', companion: '혼자', place: '제주시', env: '실내 중심', hours: 4, note: '', ...over })

test('제주 검색은 폐기 예정인 areaCode 대신 법정동 시도코드를 쓴다', async () => {
  await searchTour({ keyword: '박물관', contentTypeId: '14' })
  await searchTour({ contentTypeId: '14' })
  for (const u of calls) {
    assert.equal(u.searchParams.get('lDongRegnCd'), '50')
    assert.equal(u.searchParams.has('areaCode'), false)
  }
})

test('지역 조회에 문화시설이 없으면 좌표 기반 조회로 실내 코스를 만든다', async () => {
  nearby['14'] = [place('1', '테스트 박물관', '14'), place('2', '테스트 미술관', '14', 33.51)]
  const { course, mode } = await buildFallbackCourse(prefs())
  assert.equal(mode, 'rules')
  assert.equal(course.stops[0].type, '14')
  assert.match(course.summary, /문화시설 중심/)
})

test('서귀포시를 고르면 서귀포 좌표에서 찾는다', async () => {
  nearby['14'] = [place('1', '서귀포 박물관', '14', 33.25, 126.56, '제주특별자치도 서귀포시 테스트로 1')]
  const { course } = await buildFallbackCourse(prefs({ place: '서귀포시' }))
  assert.equal(course.stops[0].name, '서귀포 박물관')
  const u = calls.find((c) => c.pathname.endsWith('locationBasedList2'))
  assert.ok(Number(u.searchParams.get('mapY')) < 33.4)
})

test('문화시설이 전혀 없으면 야외 장소로 대신하고 그 사실을 알린다', async () => {
  regional['12'] = [place('3', '한라 숲길', '12')]
  const { course } = await buildFallbackCourse(prefs())
  assert.equal(course.stops[0].name, '한라 숲길')
  assert.doesNotMatch(course.summary, /문화시설 중심/)
  assert.doesNotMatch(course.conditions, /문화시설을 우선 조회했어요/)
  assert.match(course.notes, /실내 장소를 찾지 못해/)
})

test('지역 조회에 문화시설이 있으면 그대로 쓴다', async () => {
  regional['14'] = [place('4', '제주 미술관', '14')]
  const { course } = await buildFallbackCourse(prefs())
  assert.equal(course.stops[0].name, '제주 미술관')
  assert.doesNotMatch(course.notes, /실내 장소를 찾지 못해/)
})

test('음식점만 있는 코스를 문화시설 코스라고 설명하지 않는다', async () => {
  regional['39'] = [place('5', '테스트 식당', '39')]
  const { course } = await buildFallbackCourse(prefs({ purpose: '미식과 함께하는 휴식' }))
  assert.equal(course.stops[0].type, '39')
  assert.doesNotMatch(course.summary + course.conditions, /문화시설 중심|문화시설을 우선/)
})
