#!/usr/bin/env python3
"""단지별 준공연도(years.json)를 국토교통부 실거래 자료에서 채운다. 인증키는 환경 변수 DATA_GO_KR_KEY에서만 읽는다.

사용: python3 complexes.py [개월 수, 기본 2]
"""
import json, os, sys, time, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
PATH = os.path.join(HERE, "years.json")
URL = "https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev"
GUS = {"11710": "송파구", "11740": "강동구"}


def fetch(job):
    code, ym = job
    raw = urllib.parse.unquote(os.environ["DATA_GO_KR_KEY"].strip())
    q = urllib.parse.urlencode({"LAWD_CD": code, "DEAL_YMD": ym, "numOfRows": 5000, "pageNo": 1, "serviceKey": raw})
    for i in range(4):
        try:
            with urllib.request.urlopen(f"{URL}?{q}", timeout=20) as r:
                root = ET.fromstring(r.read())
            if (root.findtext(".//resultCode") or "") not in ("00", "000"):
                raise ValueError("응답 코드 " + (root.findtext(".//resultCode") or "없음"))
            out = {}
            for it in root.iter("item"):
                g = lambda n: (it.findtext(n) or "").strip()
                if g("buildYear").isdigit():
                    out[f"{GUS[code]}|{g('umdNm')}|{g('aptNm')}"] = int(g("buildYear"))
            return out
        except Exception as e:  # 주소에 인증키가 있으므로 오류 내용은 출력하지 않는다.
            err = type(e).__name__
            time.sleep(1 + i)
    print(f"{GUS[code]} {ym} 준공연도를 읽지 못했습니다: {err}")
    return {}


def update(months=2):
    try:
        with open(PATH, encoding="utf-8") as h:
            years = json.load(h)
    except FileNotFoundError:
        years = {}
    now = datetime.now(timezone(timedelta(hours=9)))
    n = now.year * 12 + now.month - 1
    jobs = [(c, f"{(n - i) // 12}{(n - i) % 12 + 1:02d}") for c in GUS for i in range(months)]
    with ThreadPoolExecutor(3) as pool:
        for r in pool.map(fetch, jobs):
            years.update(r)
    with open(PATH, "w", encoding="utf-8") as h:
        json.dump(dict(sorted(years.items())), h, ensure_ascii=False, indent=0)
    return years


if __name__ == "__main__":
    print(f"준공연도 {len(update(int(sys.argv[1]) if len(sys.argv) > 1 else 2))}개 단지")
