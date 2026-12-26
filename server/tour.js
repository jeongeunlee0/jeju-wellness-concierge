// 한국관광공사 TourAPI (국문 관광정보 서비스 KorService2)
const BASE = 'https://apis.data.go.kr/B551011/KorService2';

export async function searchTour({ keyword = '', contentTypeId = '12', rows = 10 } = {}) {
  if (!process.env.DATA_GO_KR_KEY) throw new Error('DATA_GO_KR_KEY 가 설정되지 않았어요 (.env.local / Vercel 환경변수 확인)');
  const params = new URLSearchParams({
    serviceKey: process.env.DATA_GO_KR_KEY, // ★ Decoding 키
    MobileOS: 'ETC',
    MobileApp: 'JejuIP',
    _type: 'json',
    numOfRows: String(rows),
    pageNo: '1',
    lDongRegnCd: '50', // 50 = 제주 (법정동 시도코드. 예전 areaCode=39 는 폐기 예정이라 결과가 빠진다)
  });
  if (contentTypeId) params.set('contentTypeId', contentTypeId);
  const op = keyword ? 'searchKeyword2' : 'areaBasedList2';
  if (keyword) params.set('keyword', keyword);

  const r = await fetch(`${BASE}/${op}?${params}`);
  const text = await r.text();
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error('TourAPI 응답이 JSON이 아님: ' + text.slice(0, 120)); }

  const err = data?.OpenAPI_ServiceResponse?.cmmMsgHeader;
  if (err) throw new Error('TourAPI 오류: ' + (err.returnAuthMsg ?? err.errMsg));
  const item = data?.response?.body?.items?.item;
  const list = !item ? [] : Array.isArray(item) ? item : [item];
  return list.map((p) => ({
    id: p.contentid, title: p.title, addr: p.addr1,
    image: p.firstimage ? String(p.firstimage).replace(/^http:\/\//, 'https://') : '', lng: p.mapx, lat: p.mapy, type: p.contenttypeid,
  }));
}
