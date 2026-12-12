import requests
from bs4 import BeautifulSoup
from playwright.async_api import async_playwright
import re
import random
from PIL import Image
from io import BytesIO
from pathlib import Path
import asyncio
import json

img_session = requests.Session()
img_session.headers.update({
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
})

def extract_urls(dictionary, start_page=1, max_pages=5):
    page = 1

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept-Language": "ru-RU,ru;q=0.9",
    }

    while page <= max_pages:
        url = (
            f"https://yandex.by/games/all-games?page={start_page+page}"
        )

        response = requests.get(url, headers=headers, timeout=random.uniform(2,4))
        response.raise_for_status()

        html = response.text

        soup = BeautifulSoup(html, "html.parser")

        for a in soup.find_all("a", href=True):
            if "/app/" in a["href"]:
                if a.get_text(strip=True) != "":
                    match = re.search(r"app-id=(\d+)", a["href"])
                    dictionary.update({match.group(1): f"https://yandex.by/games/all-games#app={match.group(1)}"})

        page+=1

def save_game_icon(url: str, IMG_DIR: str, app_id: int, size: tuple[int, int] = (128, 128)) -> str:
    file_path = IMG_DIR / f"{str(app_id)}.jpg"

    if file_path.exists():
        return str(file_path)

    try:
        resp = img_session.get(url, timeout=10)
        resp.raise_for_status()

        img = Image.open(BytesIO(resp.content)).convert("RGB")
        
        if img.size != size:
          img.resize(size, Image.Resampling.LANCZOS)

        img.save(file_path, format="JPEG", quality=90)
        return str(file_path.relative_to("drive/MyDrive"))
    except Exception as e:
        print(f"Не удалось скачать {url} для {app_id}: {e}")
        return None

def parse_game_card(desc, IMG_DIR:str, app_id: str) -> dict:
    def get_text(parent, tag, **kwargs):
        el = parent.find(tag, **kwargs) if parent else None
        return el.get_text(" ", strip=True) if el else None

    name_age = desc.find("header", class_="game-page__title-wrap")
    dev_cat = desc.find("ul", class_="game-page__categories")
    tags_sec = desc.find("section", class_="game-page__tags")

    img_url = desc.find("section", class_="game-page__short-description-content").find("img").get("src")
    img_path = save_game_icon(img_url, IMG_DIR, str(app_id))

    ya_raw = get_text(desc, "span", class_="game-quality-score__value")
    users_raw = get_text(desc, "span", class_="game-rating-description__rating")

    return {
        "app_id": app_id,
        "Game name": get_text(name_age, "h1"),
        "age restriction": get_text(name_age, "span"),
        "developer": get_text(dev_cat, "li", class_="game-page__developer"),
        "categories": [li.get_text(strip=True) for li in dev_cat.find_all("li", class_="game-page__category")] if dev_cat else [],
        "Yandex quality": int(ya_raw) if ya_raw and ya_raw.isdigit() else None,
        "Users quality": float(users_raw.replace(",", ".")) if users_raw else None,
        "Description": get_text(desc, "div", itemprop="description"),
        "Game tags": [a.get_text(strip=True) for a in tags_sec.find_all("a")] if tags_sec else [],
        "icon path": img_path
    }

async def worker(sem: asyncio.Semaphore, context, IMG_DIR:str, DATA_FILE:str, app_id: str, url: str, file_lock: asyncio.Lock, parsed_ids: set):
    if app_id in parsed_ids:
        return

    async with sem:
        page = await context.new_page()
        try:
            await page.route("**/*", lambda route: route.abort() 
                             if route.request.resource_type in ["media", "font"] 
                             else route.continue_())

            await page.goto(url, wait_until="domcontentloaded", timeout=150000)
            await page.wait_for_selector("div.game-page", timeout=100000)
            try:
                await page.wait_for_selector(
                    "span.game-quality-score__value, span.game-rating-description__rating",
                    timeout=30000
                )
                await page.wait_for_timeout(200)
            except Exception:
                pass

            html = await page.content()
            soup = BeautifulSoup(html, "html.parser")
            desc = soup.find("div", class_="game-page")

            if desc:
                row = parse_game_card(desc, IMG_DIR, app_id)
                
                async with file_lock:
                    with open(DATA_FILE, "a", encoding="utf-8") as f:
                        f.write(json.dumps(row, ensure_ascii=False) + "\n")
                    parsed_ids.add(app_id)

            await asyncio.sleep(random.uniform(0.5, 1.5))

        except Exception as e:
            print(f"Ошибка на {app_id}: {e}")
        finally:
            await page.close()

async def run_parallel_parser(CONCURRENCY:int, IMG_DIR:str, DATA_FILE:str, games_to_parse: dict, parsed_ids: set):
    sem = asyncio.Semaphore(CONCURRENCY)
    file_lock = asyncio.Lock()

    async with async_playwright() as p:
        browser = await p.chromium.launch(
            headless=True,
            args=["--no-sandbox", "--disable-dev-shm-usage"]
        )
        context = await browser.new_context(
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        )

        tasks = [
            worker(sem, context, IMG_DIR, DATA_FILE, str(app_id), url, file_lock, parsed_ids)
            for app_id, url in games_to_parse.items()
        ]
        await asyncio.gather(*tasks)
        await browser.close()