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
  return {
    summary: cleanText(course?.summary) || '휴식 선호에 맞춘 제주 코스예요.',
    stops,
    conditions: cleanText(course?.conditions),
    notes: cleanText(course?.notes) || '운영시간과 휴무일은 장소별 방문 가이드에서 확인하세요.',
  }
}
