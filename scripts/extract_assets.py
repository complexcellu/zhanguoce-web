#!/usr/bin/env python3
"""
Extract authentic 1992 DOS 《戰國策》 assets & game data into web-ready PNGs and JSON.
Reads WS.EXE, GEN.BDT, WSGMDT.TIM, LSWS.MAP, GEN.KCU, WS5.KCU, and CP.DAT.
"""

import argparse
import json
import os
import struct
from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw

DEFAULT_SRC = (
    "/home/yuanping/.gemini/antigravity/brain/"
    "9998ee85-9e10-4c4d-bfc2-7d83027bf58b/scratch/game/extracted/戰國策/WS"
)

COUNTRIES = [
    {"id": 1, "name": "秦國", "short": "秦", "title": "西陲強蠻‧秦國", "color": "#484858", "accent": "#e0b84c"},
    {"id": 2, "name": "楚國", "short": "楚", "title": "江南大國‧楚國", "color": "#b83b2a", "accent": "#f2a399"},
    {"id": 3, "name": "齊國", "short": "齊", "title": "東方之帝‧齊國", "color": "#2874a6", "accent": "#85c1e9"},
    {"id": 4, "name": "燕國", "short": "燕", "title": "北方之狐‧燕國", "color": "#7d3c98", "accent": "#d2b4de"},
    {"id": 5, "name": "趙國", "short": "趙", "title": "三晉之首‧趙國", "color": "#ca6f1e", "accent": "#f5b041"},
    {"id": 6, "name": "魏國", "short": "魏", "title": "中原強權‧魏國", "color": "#239b56", "accent": "#82e0aa"},
    {"id": 7, "name": "韓國", "short": "韓", "title": "強弩之末‧韓國", "color": "#138d75", "accent": "#76d7c4"},
    {"id": 8, "name": "魯國", "short": "魯", "title": "禮儀之邦‧魯國", "color": "#b7950b", "accent": "#f7dc6f"},
    {"id": 9, "name": "宋國", "short": "宋", "title": "末代霸主‧宋國", "color": "#616a6b", "accent": "#bfc9ca"},
]

CITY_NAMES = [
    "",
    "襄平", "陽樂", "無終", "漁陽", "沮陽", "代城", "臨淄", "即墨", "琅邪", "東垣",
    "曲阜", "巨鹿", "桑丘", "平城", "邯鄲", "朝歌", "睢陽", "雲中", "晉陽", "上黨",
    "洛陽", "大梁", "郯城", "番陽", "會稽", "九原", "膚施", "安邑", "新鄭", "召陵",
    "義渠", "狄道", "咸陽", "房陵", "郢都", "東冶", "南鄭", "巴城", "夷陵", "成都",
]

SCENARIOS_META = [
    {"id": 0, "name": "桂陵之戰", "subtitle": "西元前 354 年‧圍魏救趙", "description": "魏國兵威正盛、龐涓坐鎮大梁；齊國有田忌、孫臏坐鎮臨淄，秦國商鞅變法初起。"},
    {"id": 1, "name": "馬陵之戰", "subtitle": "西元前 341 年‧減灶誘敵", "description": "齊國吞併朝歌實力大增，孫臏與龐涓再度對決於中原；列國縱橫初現端倪。"},
    {"id": 2, "name": "丹陽之戰", "subtitle": "西元前 312 年‧秦楚爭雄", "description": "秦相張儀、名將白起崛起，版圖擴至九城；楚國屈原在朝，列強鼎立之勢成形。"},
    {"id": 3, "name": "燕滅齊之戰", "subtitle": "西元前 284 年‧樂毅伐齊", "description": "宋國已滅，秦趙各擁五萬大軍稱雄東西；燕國名將樂毅掛帥，欲雪齊國宿怨。"},
]

FORMATION_NAMES = ["魚鱗陣", "鶴翼陣", "雁行陣", "長蛇陣", "偃月陣", "弓矢陣", "衡軛陣", "八方陣"]

# Verified 1..333 officer names from WS.STR section 0
OFFICER_NAMES = [
    "---",
    # 1..41
    "黃歇", "廉頗", "公孫戌", "魯仲連", "公叔座", "田文", "許歷", "呂不韋", "魏無忌", "李克",
    "孫臏", "貂勃", "肥義", "范雎", "韓非", "昭雎", "公孫鞅", "樂毅", "吳起", "李牧",
    "郭隗", "鞠武", "龐涓", "趙括", "毛遂", "任座", "太史敫", "任章", "縮高", "田單",
    "段規", "江乙", "觸龍", "魏齊", "藺相如", "趙奢", "虞卿", "毛公", "姬丹", "豫讓", "張儀",
    # 42..83
    "李園", "鄭國", "將渠", "苟變", "白起", "蘇秦", "聶政", "樂間", "須賈", "魏冉",
    "子之", "周子", "魏駒", "馮亭", "樊於期", "栗腹", "趙勝", "王賁", "王蠋", "晉鄙",
    "公孫龍", "朱亥", "田忌", "孔穿", "莊暴", "許綰", "張孟談", "無疆", "屈原", "劇辛",
    "荊軻", "李斯", "唐雎", "侯嬴", "田嬰", "蔡澤", "俠累", "司馬錯", "大戊午", "朱英", "嚴遂", "甘茂",
    # 84..125
    "靳尚", "騎劫", "市被", "尸佼", "孟說", "張生", "蟻虱", "公孫丑", "王詡", "告子",
    "薛公", "王稽", "田盼", "申不害", "甘龍", "荀況", "卿秦", "樗里子", "向壽", "羋戎",
    "昭陽", "烏獲", "種首", "檀子", "宋牼", "北宮黝", "蒙驁", "段干木", "王驩", "樂羊",
    "任鄙", "公儀潛", "翟璜", "墨翟", "公孫衍", "孟軻", "蘇代", "東野獲", "它囂", "慎到", "蕭不疑", "齊明",
    # 126..167
    "史起", "李冰", "荀欣", "列禦寇", "昭奚恤", "田駢", "孔順", "黔夫", "環淵", "尉繚",
    "滕更", "壺丘子林", "隨巢", "莊周", "南公子", "牛畜", "孔白", "秦舞陽", "唐勒", "徐無鬼",
    "蘇厲", "顏闔", "惠施", "芒卯", "青并", "挈薄", "東郭順子", "石申", "大心子成", "樓緩",
    "公仲侈", "北宮錡", "兒良", "羋嬰", "李悝", "尹文", "田子方", "景差", "夷之", "將鉅子", "捷子", "淳于越",
    # 168..209
    "陳良", "無弋爰劍", "田光", "延陵玉", "帶佗", "雍門周", "陳軫", "長息", "王翦", "充虞",
    "宋玉", "桃應", "咸丘蒙", "屋廬連", "陳相", "彭更", "禽滑釐", "樂正克", "縣子石", "王史氏",
    "公都子", "王廖", "我子", "更贏", "師經", "長盧", "范座", "朱倉", "垣齮", "牛缺",
    "申詳", "如耳", "宋就", "孟賁", "屈侯鮒", "香居", "莊蹻", "寒泉子", "諒毅", "諸發", "鍾離子", "韓憑",
    # 210..251
    "顏斶", "子良", "子虎", "干將", "黥布", "王陵", "王齮", "公儀休", "公中緩", "公仲連",
    "孔斌", "尹澤", "項梁", "王業", "王順", "王錯", "王齕", "王斗", "王奢", "去期",
    "史疾", "司馬尚", "甘羅", "司馬熹", "田巴", "田過", "田稷", "田贊", "陳莊", "白圭",
    "公輸般", "后勝", "李從", "西門豹", "伯樂", "希旱", "希寫", "希卑", "李兌", "李信", "李同", "杜摯",
    # 252..293
    "辛張", "辛櫟", "於陵子終", "周最", "周醜", "孟卯", "冷向", "東野稷", "東郭子綦", "牧犢子",
    "扁鵲", "南文子", "南榮趎", "南伯子綦", "姚賈", "昭常", "昭蓋", "昭魚", "昭忘", "馬服",
    "胡衍", "唐舉", "夏無且", "徐尚", "趙襄子", "徐吾", "高漸離", "高固", "高行", "高子",
    "城渾", "紛疆", "趙高", "張丑", "張旄", "淳于髡", "莊辛", "莊舄", "畢成", "淖齒", "郭開", "陳舉",
    # 294..333
    "鹿毛壽", "畢戰", "景陽", "曾參", "然友", "馮喜", "馮驩", "琴高", "甯越", "雍沮",
    "雍門子狄", "楊朱", "翟景", "端木叔", "蒙嘉", "趙利", "趙禹", "趙豹", "箕季", "臧倉",
    "嫪毐", "慶秦", "樂乘", "鄭安平", "鄭詹尹", "彌子瑕", "檀弓", "薛君州", "隰斯彌", "騫重",
    "顏叔子", "顏率", "魏咎", "龐蔥", "羅敷", "鄒奭", "鄒忌", "鄒衍", "徐福", "扶蘇",
]

ENDING_POEMS = {
    1: [
        "地處西陲偏僻境", "商君峻法富強贏", "興師中原問九鼎", "睥睨群雄縱神鷹",
        "勢若雷霆揮軍進", "所向披靡敵驚心", "輾轉千里天下統", "始皇稱帝始留名",
    ],
    2: [
        "紅塵溷濁世不明", "蟬翼為重千鈞輕", "南方有蠻古名荊", "逐鹿中原不稱卿",
        "強兵悍將皆為用", "風雲際會蹄聲隆", "來往征戰乾坤定", "鐵騎踏破宇內驚",
    ],
    3: [
        "桓公尊王攘夷狄", "管子制法奠齊基", "田氏驅君東稱帝", "大展雄圖志莫羈",
        "滅宋擊楚攻三晉", "追南逐北復征西", "今朝得償鴻鵠意", "毋忘在莒安平君",
    ],
    4: [
        "燕齊自來素有釁", "復仇但憑樂將軍", "欲批龍鱗退強贏", "慷慨荊卿俠客行",
        "九王位坐泰山尊", "雲行雨施恩澤崇", "勁旅利若莫邪鋒", "宇內歸心萬世隆",
    ],
    5: [
        "晉國三分莫能合", "趙國居首朝賢哲", "天下英豪入其彀", "完璧不使虎狼得",
        "橫戈躍馬揚鞭策", "肉袒負荊將相和", "兵驍將勇戰皆克", "頤指如意制山河",
    ],
    6: [
        "群雄爭起懷鬼胎", "龐涓傲立大言牌", "霖雨蒼生君和靄", "遠者悅服近者來",
        "將相勇武相有才", "險阻不懼艱難排", "一戰功成青史改", "龍驤虎步跨四海",
    ],
    7: [
        "虎狼環伺爭食羊", "鋒鏑餘生命罹殃", "土應天命瑞符降", "得人者昌失者亡",
        "錦繡江山若金湯", "我武維揚震四疆", "天子本居帝王鄉", "群雄遵從不踰牆",
    ],
    8: [
        "創業垂統綱常繼", "蘩毅之國守禮儀", "羅列侯國心有異", "孽黨蜂騰妖如蟻",
        "干戈不息煙塵起", "民苦大旱望雲霓", "揮戈迴日風雲際", "赤縣神州復歸姬",
    ],
    9: [
        "千魔蕩蕩白陽天", "難定紛紛甲子年", "周旋強衡彈丸地", "麻雀雖小五臟全",
        "眾志成城天地變", "運籌帷幄方寸間", "兵精將勇神龍現", "登頂封禪泰山巔",
    ],
}


def decode_4plane(chunk: bytes, bw: int, rows: int, pal: list[tuple[int, int, int]], transparent_black: bool = False) -> Image.Image:
    mode = "RGBA" if transparent_black else "RGB"
    im = Image.new(mode, (bw * 8, rows))
    px = im.load()
    psize = bw * rows
    for y in range(rows):
        for bx in range(bw):
            b0 = chunk[0 * psize + y * bw + bx]
            b1 = chunk[1 * psize + y * bw + bx]
            b2 = chunk[2 * psize + y * bw + bx]
            b3 = chunk[3 * psize + y * bw + bx]
            for bit in range(8):
                m = 1 << (7 - bit)
                c = (
                    (1 if (b0 & m) else 0)
                    | ((1 if (b1 & m) else 0) << 1)
                    | ((1 if (b2 & m) else 0) << 2)
                    | ((1 if (b3 & m) else 0) << 3)
                )
                r, g, b = pal[c]
                if transparent_black and c == 0:
                    px[bx * 8 + bit, y] = (0, 0, 0, 0)
                elif transparent_black:
                    px[bx * 8 + bit, y] = (r, g, b, 255)
                else:
                    px[bx * 8 + bit, y] = (r, g, b)
    return im


def build_portraits(ws_dir: Path, pal: list[tuple[int, int, int]], out_path: Path) -> None:
    gk = (ws_dir / "GEN.KCU").read_bytes()
    cols, rows_grid = 19, 18
    pw, ph = 72, 75
    sheet = Image.new("RGB", (cols * pw, rows_grid * ph), (21, 18, 15))
    for gid in range(1, 334):
        idx = gid - 1
        chunk = gk[idx * 2700 : (idx + 1) * 2700]
        im = decode_4plane(chunk, 9, 75, pal)
        c, r = idx % cols, idx // cols
        sheet.paste(im, (c * pw, r * ph))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, optimize=True)
    print(f"Generated {out_path} ({sheet.size})")


def build_title_and_icons(ws_dir: Path, pal: list[tuple[int, int, int]], public_dir: Path) -> None:
    d5 = (ws_dir / "WS5.KCU").read_bytes()
    # WS5.KCU contains two 320x200 halves (offset 22 and offset 32026) -> combine into 640x200
    w0, h0 = struct.unpack_from("<HH", d5, 18)
    off0 = 22
    w1, h1 = struct.unpack_from("<HH", d5, 32022)
    off1 = 32026
    im_left = decode_4plane(d5[off0 : off0 + w0 * h0 * 4], w0, h0, pal, transparent_black=True)
    im_right = decode_4plane(d5[off1 : off1 + w1 * h1 * 4], w1, h1, pal, transparent_black=True)
    combined = Image.new("RGBA", ((w0 + w1) * 8, max(h0, h1)), (0, 0, 0, 0))
    combined.paste(im_left, (0, 0))
    combined.paste(im_right, (w0 * 8, 0))
    # Crop tight bounding box with small padding
    bbox = combined.getbbox()
    if bbox:
        combined = combined.crop(bbox)
    title_out = public_dir / "assets" / "title.png"
    title_out.parent.mkdir(parents=True, exist_ok=True)
    combined.save(title_out, optimize=True)
    print(f"Generated {title_out} ({combined.size})")

    # Generate PWA app icons (192x192, 512x512) with classic ink-gold seal aesthetic
    for size in (192, 512):
        icon = Image.new("RGBA", (size, size), (21, 18, 15, 255))
        draw = ImageDraw.Draw(icon)
        pad = max(8, size // 16)
        border = max(3, size // 48)
        draw.rectangle([pad, pad, size - pad, size - pad], outline=(212, 175, 55, 255), width=border)
        inner = pad + border * 3
        draw.rectangle([inner, inner, size - inner, size - inner], outline=(184, 59, 42, 220), width=max(2, border // 2))
        # Paste scaled "戰國" or full calligraphy centered, plus red seal badge
        target_w = size - inner * 3
        ratio = target_w / combined.width
        scaled = combined.resize((target_w, max(1, int(combined.height * ratio))), Image.Resampling.NEAREST)
        ix = (size - scaled.width) // 2
        iy = (size - scaled.height) // 2
        icon.paste(scaled, (ix, iy), scaled)
        # Small cinnabar seal square at bottom-right
        s_sz = size // 6
        sx = size - inner - s_sz - border * 2
        sy = size - inner - s_sz - border * 2
        draw.rectangle([sx, sy, sx + s_sz, sy + s_sz], fill=(184, 59, 42, 255))
        icon_out = public_dir / "icons" / f"icon-{size}.png"
        icon_out.parent.mkdir(parents=True, exist_ok=True)
        icon.save(icon_out, optimize=True)
        print(f"Generated {icon_out} ({icon.size})")


def decode_indices_4plane(chunk: bytes, bw: int, rows: int) -> list[list[int]]:
    grid = [[0] * (bw * 8) for _ in range(rows)]
    psize = bw * rows
    for y in range(rows):
        for bx in range(bw):
            b0 = chunk[0 * psize + y * bw + bx]
            b1 = chunk[1 * psize + y * bw + bx]
            b2 = chunk[2 * psize + y * bw + bx]
            b3 = chunk[3 * psize + y * bw + bx]
            for bit in range(8):
                m = 1 << (7 - bit)
                grid[y][bx * 8 + bit] = (
                    (1 if (b0 & m) else 0)
                    | ((1 if (b1 & m) else 0) << 1)
                    | ((1 if (b2 & m) else 0) << 2)
                    | ((1 if (b3 & m) else 0) << 3)
                )
    return grid


def build_world_map_and_scenes(
    ws_dir: Path,
    pal: list[tuple[int, int, int]],
    seed_x: list[int],
    seed_y: list[int],
    public_dir: Path,
) -> None:
    d1 = (ws_dir / "WS1.KCU").read_bytes()
    g0 = decode_indices_4plane(d1[114 + 4 : 114 + 4 + 40 * 350 * 4], 40, 350)
    g1 = decode_indices_4plane(d1[56118 + 4 : 56118 + 4 + 40 * 350 * 4], 40, 350)
    full = [g0[y] + g1[y] for y in range(350)]

    # Crop exact map viewport: x in [0, 465), y in [39, 238) -> 465x199
    x0, y0, w, h = 0, 39, 465, 199
    mask_grid = [[0] * w for _ in range(h)]
    for cid in range(1, 41):
        sx, sy = seed_x[cid], seed_y[cid]
        q = deque([(sx, sy)])
        cnt = 0
        while q:
            x, y = q.popleft()
            if x < x0 or x >= x0 + w or y < y0 or y >= y0 + h:
                continue
            mx, my = x - x0, y - y0
            if mask_grid[my][mx] != 0 or full[y][x] == 0:
                continue
            mask_grid[my][mx] = cid
            cnt += 1
            q.append((x + 1, y))
            q.append((x - 1, y))
            q.append((x, y + 1))
            q.append((x, y - 1))
        assert 100 <= cnt <= 5000, f"Province {cid} unexpected fill count {cnt}"

    mask_im = Image.new("L", (w, h), 0)
    mask_px = mask_im.load()
    base_im = Image.new("RGBA", (w, h), (0, 0, 0, 255))
    base_px = base_im.load()
    for my in range(h):
        for mx in range(w):
            cid = mask_grid[my][mx]
            mask_px[mx, my] = cid
            c_idx = full[y0 + my][x0 + mx]
            if cid > 0 and c_idx == 15:
                base_px[mx, my] = (0, 0, 0, 0)
            else:
                r, g, b = pal[c_idx]
                base_px[mx, my] = (r, g, b, 255)

    assets_dir = public_dir / "assets"
    assets_dir.mkdir(parents=True, exist_ok=True)
    mask_im.save(assets_dir / "map_mask.png", optimize=True)
    base_im.save(assets_dir / "map_base.png", optimize=True)
    print(f"Generated map_mask.png & map_base.png ({w}x{h})")

    # Decode 5 256-color VGA scenes from WS4.KCU (320x120 each)
    d4 = (ws_dir / "WS4.KCU").read_bytes()
    off = 0x1E
    for k in range(5):
        sw, sh = struct.unpack_from("<HH", d4, off)
        off += 4
        sim = Image.new("RGB", (sw, sh))
        spx = sim.load()
        for sy in range(sh):
            for sx in range(sw):
                spx[sx, sy] = pal[d4[off + sy * sw + sx]]
        off += sw * sh
        sim.save(assets_dir / f"scene_{k}.png", optimize=True)
    print("Generated scene_0..4.png (320x120)")


def extract_game_data(ws_dir: Path, pal: list[tuple[int, int, int]], public_dir: Path, out_json: Path) -> None:
    exe = (ws_dir / "WS.EXE").read_bytes()
    hdr_size = struct.unpack_from("<H", exe, 8)[0] * 16
    ds = exe[hdr_size + 0x3DD40 :]

    city_map = list(ds[0x0FF2 : 0x0FF2 + 13])
    gen_map = list(ds[0x0FFF : 0x0FFF + 16])
    country_ega_idx = list(ds[0x0878 : 0x0878 + 10])
    seed_x = [struct.unpack_from("<H", ds, 0x07C6 + i * 2)[0] for i in range(41)]
    seed_y = [struct.unpack_from("<H", ds, 0x0816 + i * 2)[0] for i in range(41)]

    build_world_map_and_scenes(ws_dir, pal, seed_x, seed_y, public_dir)

    # Adjacency table (41 x 9 bytes at DS:0x00dc)
    adj_table: dict[int, list[int]] = {}
    for cid in range(1, 41):
        row = ds[0x00DC + cid * 9 : 0x00DC + (cid + 1) * 9]
        neighbors = []
        for b in row:
            if b == 255 or b == 0:
                break
            neighbors.append(int(b))
        adj_table[cid] = neighbors

    max_wall = [int(b) for b in ds[0x024D : 0x024D + 41]]
    city_coords = [struct.unpack_from("<HH", ds, 0x0A4A + i * 4) for i in range(40)]

    formation_grids = []
    for fid in range(8):
        raw_grid = list(ds[0x0E14 + fid * 25 : 0x0E14 + (fid + 1) * 25])
        grid_2d = [raw_grid[r * 5 : (r + 1) * 5] for r in range(5)]
        formation_grids.append({
            "id": fid,
            "name": FORMATION_NAMES[fid],
            "short": FORMATION_NAMES[fid][0],
            "grid": grid_2d,
        })

    # LSWS.MAP (40 city battlefields x 630 bytes, 14 rows x 15 cols)
    lsws = (ws_dir / "LSWS.MAP").read_bytes()
    cities_static = []
    for cid in range(1, 41):
        chunk = lsws[(cid - 1) * 630 : cid * 630]
        battle_map = []
        for r in range(14):
            row_terr = [int(chunk[(r * 15 + c) * 2]) for c in range(15)]
            battle_map.append(row_terr)
        x, y = city_coords[cid - 1]
        cities_static.append({
            "id": cid,
            "name": CITY_NAMES[cid],
            "x": int(x),
            "y": int(y),
            "seedX": int(seed_x[cid]),
            "seedY": int(seed_y[cid] - 39),
            "maxWall": max_wall[cid],
            "neighbors": adj_table[cid],
            "battleMap": battle_map,
        })

    # GEN.BDT (333 base generals)
    gen_bdt = (ws_dir / "GEN.BDT").read_bytes()
    assert len(OFFICER_NAMES) == 334, f"Expected 334 officer names, got {len(OFFICER_NAMES)}"
    generals_base = []
    off = 2
    for gid in range(1, 334):
        vals = [struct.unpack_from("<H", gen_bdt, off + k * 2)[0] & 0xFF for k in range(7)]
        off += 14
        generals_base.append({
            "id": gid,
            "name": OFFICER_NAMES[gid],
            "zhi": vals[0],
            "xin": vals[1],
            "ren": vals[2],
            "yong": vals[3],
            "yan": vals[4],
            "appearYearBC": 360 - vals[5],
            "lifespan": vals[6],
        })

    # WSGMDT.TIM (4 scenarios)
    tim = (ws_dir / "WSGMDT.TIM").read_bytes()
    scenarios = []
    for sc in range(4):
        p = sc * 0x2FE2

        def r16() -> int:
            nonlocal p
            v = struct.unpack_from("<h", tim, p)[0]
            p += 2
            return v

        _unk0, year_idx, month = r16(), r16(), r16()
        cities_state = []
        for cid in range(1, 41):
            rec = [0] * 19
            for k in range(13):
                rec[city_map[k]] = r16()
            raw_budget = rec[18]
            cities_state.append({
                "id": cid,
                "owner": rec[0],
                "gold": rec[6],
                "grain": rec[7],
                "support": rec[8],
                "population": rec[9] + 900,
                "agriculture": rec[10],
                "commerce": rec[11],
                "floodControl": rec[12],
                "wall": rec[13],
                "adminMode": rec[14],
                "governorId": rec[16],
                "budget": raw_budget if raw_budget > 0 else max(10, rec[6] // 8),
            })

        generals_state = []
        for gid in range(1, 334):
            rec = [0] * 25
            for k in range(16):
                rec[gen_map[k]] = r16() & 0xFF
            troops = rec[6]
            chariots = rec[15]
            if chariots > troops:
                weapon_rate = 100
            elif troops <= 0:
                weapon_rate = 0
            else:
                weapon_rate = (chariots * 100) // troops
            generals_state.append({
                "id": gid,
                "loyalty": rec[5],
                "troops": troops,
                "training": rec[8],
                "cityId": rec[9],
                "status": rec[10],
                "chariots": chariots,
                "weaponRate": weapon_rate,
                "formations": rec[17:25],
                "power": rec[16],
            })

        countries_state = []
        for cid in range(1, 10):
            cap = r16() & 0xFF
            pm = r16()
            offs = [r16() for _ in range(4)]
            countries_state.append({
                "id": cid,
                "capitalId": 0 if cap == 255 or cap == 0 else cap,
                "pmId": pm if pm > 0 else 0,
                "officials": [o if o > 0 else 0 for o in offs],
            })

        suz = [r16() & 0xFF for _ in range(1, 10)]
        for i, cobj in enumerate(countries_state):
            cobj["suzerainId"] = suz[i] if 1 <= suz[i] <= 9 else None

        diplomacy: dict[str, dict[str, dict[str, int]]] = {}
        for i in range(1, 10):
            diplomacy[str(i)] = {}
            for j in range(1, 10):
                rel, st = r16(), r16()
                diplomacy[str(i)][str(j)] = {"relation": rel, "status": st}

        scenarios.append({
            **SCENARIOS_META[sc],
            "yearBC": 360 - year_idx,
            "month": month,
            "cities": cities_state,
            "generals": generals_state,
            "countries": countries_state,
            "diplomacy": diplomacy,
        })

    countries_out = []
    for c in COUNTRIES:
        r, g, b = pal[country_ega_idx[c["id"]]]
        countries_out.append({
            **c,
            "egaColor": f"#{r:02x}{g:02x}{b:02x}",
            "poem": ENDING_POEMS[c["id"]],
        })

    payload = {
        "countries": countries_out,
        "formations": formation_grids,
        "citiesStatic": cities_static,
        "generalsBase": generals_base,
        "scenarios": scenarios,
    }
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    print(f"Generated {out_json} ({out_json.stat().st_size:,} bytes)")


TRACK_TITLES = [
    "咸陽古風 (WSM01)",
    "楚辭雅韻 (WSM02)",
    "齊風泱泱 (WSM03)",
    "薊北秋風 (WSM04)",
    "趙歌慷慨 (WSM05)",
    "大梁商聲 (WSM06)",
    "新鄭絲竹 (WSM07)",
    "曲阜禮樂 (WSM08)",
    "商丘懷古 (WSM09)",
    "縱橫捭闔 (WSM10)",
    "諸侯會盟 (WSM11)",
    "沙場點兵 (WSM12)",
    "邊塞寒角 (WSM13)",
    "戰國策主題曲 (WSM14)",
    "霸業凱旋 (WSM15)",
    "烽火激戰 (WSM16)",
]


def decode_kcu_4plane(
    path: Path, pal: list[tuple[int, int, int]], transparent_black: bool = False
) -> list[Image.Image]:
    d = path.read_bytes()
    first_off = struct.unpack_from("<I", d, 6)[0]
    n = (first_off - 6) // 4
    off = first_off
    imgs: list[Image.Image] = []
    for _ in range(n):
        if off + 4 > len(d):
            break
        bw, h = struct.unpack_from("<HH", d, off)
        off += 4
        chunk_len = bw * h * 4
        chunk = d[off : off + chunk_len]
        off += chunk_len
        if len(chunk) < chunk_len:
            break
        imgs.append(decode_4plane(chunk, bw, h, pal, transparent_black=transparent_black))
    return imgs


def build_music_json(ws_dir: Path, public_dir: Path) -> None:
    tracks = []
    for idx in range(1, 17):
        p = ws_dir / f"WSM{idx:02d}.CMF"
        d = p.read_bytes()
        assert d[:4] == b"CTMF", f"Invalid CMF header in {p}"
        _ver, inst_off, mus_off, tpb, tempo = struct.unpack_from("<HHHHH", d, 4)
        n_inst = struct.unpack_from("<H", d, 0x24)[0]
        instruments = []
        for i in range(n_inst):
            base = inst_off + i * 16
            instruments.append(list(d[base : base + 11]))

        events = []
        pos = mus_off
        status = 0
        dt_accum = 0
        while pos < len(d):
            vlq = 0
            while pos < len(d):
                b = d[pos]
                pos += 1
                vlq = (vlq << 7) | (b & 0x7F)
                if not (b & 0x80):
                    break
            dt_accum += vlq
            if pos >= len(d):
                break
            b = d[pos]
            if b & 0x80:
                status = b
                pos += 1
            cmd = status & 0xF0
            ch = status & 0x0F
            if cmd == 0x90:
                note, vel = d[pos], d[pos + 1]
                pos += 2
                if vel > 0:
                    events.append([dt_accum, 1, ch, note, vel])
                else:
                    events.append([dt_accum, 0, ch, note, 0])
                dt_accum = 0
            elif cmd == 0x80:
                note, _vel = d[pos], d[pos + 1]
                pos += 2
                events.append([dt_accum, 0, ch, note, 0])
                dt_accum = 0
            elif cmd == 0xC0:
                prog = d[pos]
                pos += 1
                events.append([dt_accum, 2, ch, prog, 0])
                dt_accum = 0
            elif cmd in (0xA0, 0xB0, 0xE0):
                pos += 2
            elif cmd == 0xD0:
                pos += 1
            elif status == 0xFF:
                mt = d[pos]
                pos += 1
                ml = d[pos]
                pos += 1
                pos += ml
                if mt == 0x2F:
                    break
            else:
                break

        tracks.append({
            "id": idx,
            "name": TRACK_TITLES[idx - 1],
            "tpb": tpb,
            "tempo": tempo,
            "instruments": instruments,
            "events": events,
        })

    out_path = public_dir / "assets" / "music.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps({"tracks": tracks}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Generated {out_path} ({out_path.stat().st_size:,} bytes, {len(tracks)} tracks)")


def build_retro_graphics(ws_dir: Path, pal: list[tuple[int, int, int]], public_dir: Path) -> None:
    assets_dir = public_dir / "assets"
    assets_dir.mkdir(parents=True, exist_ok=True)

    # 1. WS2.KCU: battle terrain tiles (32x21), country flags (32x21), clash banners (72x16)
    ws2_opaque = decode_kcu_4plane(ws_dir / "WS2.KCU", pal, transparent_black=False)
    ws2_alpha = decode_kcu_4plane(ws_dir / "WS2.KCU", pal, transparent_black=True)

    tile_indices = [97, 98, 99, 104, 101, 102, 103, 105, 100, 106]
    tiles_sheet = Image.new("RGB", (32 * len(tile_indices), 21), (20, 18, 16))
    for i, tidx in enumerate(tile_indices):
        tiles_sheet.paste(ws2_opaque[tidx], (i * 32, 0))
    tiles_sheet.save(assets_dir / "battle_tiles.png", optimize=True)

    winter_tile_indices = [97, 111, 112, 107, 113, 110, 103, 114, 114, 106]
    winter_sheet = Image.new("RGB", (32 * len(winter_tile_indices), 21), (20, 18, 16))
    for i, tidx in enumerate(winter_tile_indices):
        winter_sheet.paste(ws2_opaque[tidx], (i * 32, 0))
    winter_sheet.save(assets_dir / "battle_tiles_winter.png", optimize=True)

    flags_sheet = Image.new("RGBA", (32 * 9, 21), (0, 0, 0, 0))
    for i, fidx in enumerate(range(116, 125)):
        im = ws2_alpha[fidx]
        bbox = im.getbbox()
        if bbox:
            cropped = im.crop(bbox)
            ox = i * 32 + (32 - cropped.width) // 2
            oy = (21 - cropped.height) // 2
            flags_sheet.paste(cropped, (ox, oy), cropped)
        else:
            flags_sheet.paste(im, (i * 32, 0), im)
    flags_sheet.save(assets_dir / "battle_flags.png", optimize=True)

    banners_sheet = Image.new("RGB", (72 * 2, 16), (0, 0, 0))
    banners_sheet.paste(ws2_opaque[129], (0, 0))
    banners_sheet.paste(ws2_opaque[130], (72, 0))
    banners_sheet.save(assets_dir / "clash_banners.png", optimize=True)

    # 2. WS3.KCU: 23 event/action illustrations (160x85 each -> 4x6 grid = 640x510)
    ws3_imgs = decode_kcu_4plane(ws_dir / "WS3.KCU", pal, transparent_black=False)
    events_sheet = Image.new("RGB", (160 * 4, 85 * 6), (21, 18, 15))
    for idx, im in enumerate(ws3_imgs):
        r, c = divmod(idx, 4)
        events_sheet.paste(im, (c * 160, r * 85))
    events_sheet.save(assets_dir / "events_sheet.png", optimize=True)

    # 3. WS6.KCU: prisoner (#0), defeat screen (#1), execute (#2) (408x200 each)
    ws6_imgs = decode_kcu_4plane(ws_dir / "WS6.KCU", pal, transparent_black=False)
    ws6_imgs[0].save(assets_dir / "prisoner.png", optimize=True)
    ws6_imgs[1].save(assets_dir / "defeat.png", optimize=True)
    ws6_imgs[2].save(assets_dir / "execute.png", optimize=True)

    # 4. WS7.KCU: 9 country endings (#0..#8) + battle clash scene (#9) (408x200 each)
    ws7_imgs = decode_kcu_4plane(ws_dir / "WS7.KCU", pal, transparent_black=False)
    for cid in range(1, 10):
        ws7_imgs[cid - 1].save(assets_dir / f"ending_{cid}.png", optimize=True)
    ws7_imgs[9].save(assets_dir / "battle_clash.png", optimize=True)

    print("Generated battle_tiles.png, battle_tiles_winter.png, battle_flags.png, clash_banners.png, events_sheet.png, prisoner.png, defeat.png, execute.png, battle_clash.png, ending_1..9.png")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", default=os.environ.get("WS_SRC_DIR", DEFAULT_SRC))
    args = parser.parse_args()

    root = Path(__file__).resolve().parent.parent
    ws_dir = Path(args.src)
    cp = (ws_dir / "CP.DAT").read_bytes()
    pal = [(cp[i * 3] * 4, cp[i * 3 + 1] * 4, cp[i * 3 + 2] * 4) for i in range(256)]

    build_portraits(ws_dir, pal, root / "public" / "assets" / "portraits.png")
    build_title_and_icons(ws_dir, pal, root / "public")
    build_music_json(ws_dir, root / "public")
    build_retro_graphics(ws_dir, pal, root / "public")
    extract_game_data(ws_dir, pal, root / "public", root / "src" / "data" / "gameData.json")


if __name__ == "__main__":
    main()
