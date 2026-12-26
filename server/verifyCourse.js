// AI 가 만든 코스를 화면에 내보내기 전에 도구 결과와 대조한다 (할루시네이션 방지)
//  - 장소: 도구가 돌려준 이름과 정확히 같을 때만 verified. 일부만 겹치는 이름은 "확인 필요"로 남긴다
//  - 문장: 도구가 주지 않는 정보(전화번호·영업시간)와 의료 효과 단정은 문장 단위로 뺀다

// 띄어쓰기·괄호 설명·문장부호 차이는 같은 이름으로 본다
const squash = (v) => String(v ?? '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const full = (v) => squash(v)
const base = (v) => squash(String(v ?? '').replace(/\([^)]*\)|\[[^\]]*\]/g, ''))

export function findKnown(name, known) {
  const f = full(name), b = base(name)
  if (!b) return null
  const exact = known.find((k) => full(k.name) === f)
  if (exact) return exact
  // 괄호 설명만 다른 경우: 서로 다른 장소가 겹치면 어느 쪽인지 알 수 없으므로 확인된 것으로 보지 않는다
  const same = known.filter((k) => base(k.name) === b)
  const distinct = new Set(same.map((k) => full(k.name)))
  return distinct.size === 1 ? same[0] : null
}

const PHONE = /0\d{1,2}[-.\s)]\s?\d{3,4}[-.\s]\d{4}|\b1[5-9]\d{2}-\d{4}\b/
const HOURS = /\d{1,2}:\d{2}\s*[~\-–]\s*\d{1,2}:\d{2}|(영업|운영|이용|관람)\s?시간[은는이가]?\s*(오전|오후|\d)/
const MEDICAL = /치료|완치|처방|질병|질환|우울증|불면증|효과가 입증/
const NEGATED = /수 없|않|아닙|아니|못 |불가|보장하지|말씀드릴/

export function cleanText(value) {
  if (typeof value !== 'string') return ''
  return value.split(/(?<=[.!?。])\s+|\n+/)
    .filter((s) => !PHONE.test(s) && !HOURS.test(s) && !(MEDICAL.test(s) && !NEGATED.test(s)))
    .join(' ').trim()
}

// 문장 속 시설 이름: 고유명사처럼 보이는 "○○리조트", "○○ 스파" 를 찾아 도구 결과와 대조한다
const FACILITY = /([가-힣A-Za-z0-9]+(?:\s[가-힣A-Za-z0-9]+)?)?\s?(리조트|호텔|펜션|스파|온천|찜질방|박물관|미술관|기념관|전시관|수목원|휴양림|식당|해수욕장|해변|폭포|오름)/g
// 이름이 아니라 일반적인 설명으로 쓰인 앞말
const GENERIC = /^(이|그|저|한|두|세|첫|이곳|여기|근처|주변|가까운|조용한|작은|큰|넓은|제주|제주시|서귀포|서귀포시|실내|실외|야외|지역|다음|마지막|첫번째|두번째|같은|다른|좋은|있는|없는|하는|보는|걷는|쉬는|또는|및|와|과)$/

// 확인된 장소가 아닌 시설 이름이 나오면 true
export function mentionsUnknown(sentence, known, unverified = []) {
  const text = squash(sentence)
  if (unverified.some((n) => base(n) && text.includes(base(n)))) return true
  const names = known.map((k) => full(k.name))
  for (const m of String(sentence).matchAll(FACILITY)) {
    const words = (m[1] ?? '').split(/\s+/).filter((w) => w && !GENERIC.test(w) && !/(은|는|한|운|인|을|를|에서|에|의|로|고|서|며|면)$/.test(w))
    if (!words.length) continue
    const token = squash(words.at(-1) + m[2])
    if (!names.some((n) => n.includes(token))) return true
  }
  return false
}

export function verifyCourse(course, known, hours) {
  const list = Array.isArray(course?.stops) ? course.stops : []
  const seen = new Set()
  const stops = []
  let left = hours * 60
  for (const s of list) {
    const key = base(s?.name)
    if (!key || seen.has(key)) continue
    seen.add(key)
    const minutes = Math.round(Number(s.minutes))
    const time = Number.isFinite(minutes) && minutes > 0 ? minutes : 60
    // 고른 시간을 넘기는 장소는 뺀다 (첫 장소는 남은 시간에 맞춰 줄인다)
    if (time > left && stops.length) continue
    const used = Math.min(time, left)
    left -= used
    const hit = findKnown(s.name, known)
    stops.push({
      name: hit ? hit.name : String(s.name).trim(),
      source: hit?.source ?? s.source ?? null,
      minutes: used,
      reason: cleanText(s.reason),
      verified: Boolean(hit),
      lat: hit?.lat ? Number(hit.lat) : null, lng: hit?.lng ? Number(hit.lng) : null,
      addr: hit?.addr ?? null, id: hit?.id ?? null, type: hit?.type ?? null,
    })
    if (stops.length === 4) break
  }
  // 확인되지 않은 장소를 말하는 문장은 요약·이유·안내 어디에서든 뺀다
  const unverified = stops.filter((s) => !s.verified).map((s) => s.name)
  const safe = (v, own) => cleanText(v).split(/(?<=[.!?。])\s+/)
    .filter((s) => !mentionsUnknown(s, own ? [...known, { name: own }] : known, unverified.filter((n) => n !== own))).join(' ').trim()
  for (const s of stops) s.reason = safe(s.reason, s.name) || (s.verified ? '공공데이터에서 확인한 장소예요.' : '공공데이터에서 확인하지 못한 장소예요. 방문 전 확인이 필요해요.')
  return {
    summary: safe(course?.summary) || '휴식 선호에 맞춘 제주 코스예요.',
    stops,
    conditions: safe(course?.conditions),
    notes: safe(course?.notes) || '운영시간과 휴무일은 장소별 방문 가이드에서 확인하세요.',
  }
}
