"""#18 备料预测对照（statsforecast）。

对 30 天账本的面类销量（鱼籽炸酱面 + 芝麻热干面）建模，输出明日预测与 80% 预测区间。
只做「模型对照」，不改变页面口径：页面仍按「同星期均值 × 天气系数」给建议份数，
本脚本的结果用于在「计算依据」里补一行区间与交叉验证。

失败（缺库 / 数据异常）时以非 0 退出，调用方 ledger_server.mjs 据此降级，
页面不显示模型行，主口径不受影响。
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CSV = HERE.parent / "验收素材" / "30天账本.csv"


def load_series():
    rows = []
    for line in CSV.read_text(encoding="utf-8").strip().splitlines()[1:]:
        c = line.split(",")
        rows.append({"ds": c[0], "y": int(c[1]) + int(c[2])})
    return rows


def main():
    import pandas as pd
    from statsforecast import StatsForecast
    from statsforecast.models import AutoARIMA, SeasonalNaive

    df = pd.DataFrame(load_series())
    df["ds"] = pd.to_datetime(df["ds"])
    df["unique_id"] = "bowls"

    sf = StatsForecast(
        models=[AutoARIMA(season_length=7), SeasonalNaive(season_length=7)],
        freq="D", n_jobs=1,
    )
    fc = sf.forecast(df=df, h=1, level=[80])
    row = fc.iloc[0]

    def pick(name):
        return {
            "point": round(float(row[name]), 1),
            "lo": round(float(row[f"{name}-lo-80"]), 1),
            "hi": round(float(row[f"{name}-hi-80"]), 1),
        }

    out = {
        "target": str(row["ds"].date()),
        "n": int(len(df)),
        "level": 80,
        "primary": {"model": "AutoARIMA（周季节 7）", **pick("AutoARIMA")},
        "cross": {"model": "SeasonalNaive（上周同日）", **pick("SeasonalNaive")},
        "library": "statsforecast",
    }
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # 缺库/数据异常都降级，不影响页面主口径
        print(json.dumps({"error": str(e)[:200]}, ensure_ascii=False), file=sys.stderr)
        raise SystemExit(1)
