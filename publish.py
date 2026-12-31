#!/usr/bin/env python3
"""새로 만든 사이트 자료를 검사한 뒤 이 폴더로 옮긴다. API는 준공연도를 모르는 새 단지가 있을 때만 호출한다(complexes.py).

사용: python3 publish.py 자료폴더
자료가 오늘(한국 시간) 것이 아니거나 이상하면 아무것도 바꾸지 않고 오류로 끝난다.
"""
import csv, io, json, os, sys, urllib.parse
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
FILES = ("trades.csv", "meta.json", "sales.json")
COLS = ["date", "area", "dong", "apt", "m2", "floor", "price", "small"]


GUS = {"11710": "송파구", "11740": "강동구"}


def addresses(seen):
    """단지별 지번(addr.json)에 새 단지를 더한다. seen.json에서는 공개 자료인 구, 동, 지번, 단지 이름만 읽는다."""
    with open(os.path.join(HERE, "addr.json"), encoding="utf-8") as h:
        addr = json.load(h)
    try:
        with open(seen, encoding="utf-8") as h:
            keys = list(json.load(h))
    except (OSError, ValueError) as e:
        print(f"새 단지 주소는 더하지 못했습니다: {type(e).__name__}")
        keys = []
    for k in keys:
        code, dong, jibun, apt = k.split("|")[:4]
        js = addr.setdefault(f"{GUS[code]}|{dong}|{apt}", []) if code in GUS and jibun else []
        if jibun not in js:
            js.append(jibun)
    return json.dumps(dict(sorted(addr.items())), ensure_ascii=False, indent=0)


def new_years(rows, has_key):
    """새 단지의 준공연도를 채운다. 실패해도 게시는 계속하고 다음 날 다시 시도한다."""
    import complexes
    with open(complexes.PATH, encoding="utf-8") as h:
        years = json.load(h)
    keys = {f"{r['area']}|{r['dong']}|{r['apt']}" for r in rows}
    if has_key and keys - set(years):
        years = complexes.update()
    if keys - set(years):
        print(f"준공연도를 모르는 단지 {len(keys - set(years))}곳")


def main():
    data = {}
    for f in FILES:
        with open(os.path.join(sys.argv[1], f), encoding="utf-8", newline="") as h:
            data[f] = h.read()
    meta = json.loads(data["meta.json"])[0]
    today = datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d")
    if not meta["updated"].startswith(today):
        sys.exit(f"오늘 자료가 아니어서 게시하지 않습니다: {meta['updated']} 갱신")
    rows = list(csv.DictReader(io.StringIO(data["trades.csv"])))
    if not rows or list(rows[0]) != COLS or len(rows) != meta["count"]:
        sys.exit(f"거래 자료가 이상해 게시하지 않습니다: {len(rows)}건, 기록상 {meta['count']}건")
    with open(os.path.join(HERE, "trades.csv"), encoding="utf-8") as h:
        old = sum(1 for _ in csv.DictReader(h))
    if len(rows) < old * 0.8:
        sys.exit(f"거래가 {old}건에서 {len(rows)}건으로 크게 줄어 게시하지 않습니다.")
    json.loads(data["sales.json"])[0]["items"]
    key = os.environ.get("DATA_GO_KR_KEY", "").strip()
    if key:
        raw = urllib.parse.unquote(key)
        if any(k in t for t in data.values() for k in (key, raw, urllib.parse.quote(raw, safe=""))):
            sys.exit("자료에 인증키가 들어 있어 게시하지 않습니다.")
    data["addr.json"] = addresses(os.path.join(sys.argv[1], "..", "seen.json"))
    for f, t in data.items():
        with open(os.path.join(HERE, f), "w", encoding="utf-8", newline="") as h:
            h.write(t)
    new_years(rows, bool(key))
    print(f"{meta['updated']} 갱신, 거래 {len(rows)}건")


if __name__ == "__main__":
    main()
