/*
 * The two pages, driven in a real (headless) browser: Smudge (examples/touch.html)
 * and the visualizer page (examples/nature.html). Needs `pnpm dev-build` first.
 */
import path from "path";
import puppeteer from "puppeteer";
import { afterAll, beforeAll, describe, expect, test } from "@jest/globals";
import TestServer from "../visual/utils/testServer.js";

let server, browser;

beforeAll(async () => {
  server = new TestServer();
  await server.start();
  browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--use-gl=swiftshader", "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"],
  });
});

afterAll(async () => {
  await browser?.close();
  await server?.stop();
});

async function open(file, viewport) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto(`${server.getUrl()}/examples/${file}`);
  return page;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

describe("Smudge", () => {
  let page;
  const phone = { width: 390, height: 844, isMobile: true, hasTouch: true };

  beforeAll(async () => {
    page = await open("touch.html", phone);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForFunction(() => document.getElementById("state").textContent === "tap to start");
    await page.click("#start");
    await page.waitForFunction(() => window.__playing && window.__smudge.current);
  });
  afterAll(() => page.close());

  // A finger, sent as the pointer events a phone sends. Coordinates in CSS pixels.
  const finger = (type, x, y, id = 1) => page.evaluate((type, x, y, id) => {
    const c = document.getElementById("canvas");
    c.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", clientX: x, clientY: y, bubbles: true, isPrimary: id === 1 }));
  }, type, x, y, id);
  // The liquid's velocity at a point on the screen (CSS pixels), y up.
  const flow = (x, y) => page.evaluate((x, y) => {
    const t = window.__smudge.viz.renderer.touch;
    const fx = x / innerWidth, fy = 1 - y / innerHeight;
    return { u: t.sample(t.u, fx, fy), v: t.sample(t.v, fx, fy) };
  }, x, y);
  // Wait for the page to draw a few frames.
  const frames = (n = 3) => page.evaluate((n) => new Promise((done) => {
    const step = () => (n-- > 0 ? requestAnimationFrame(step) : done());
    step();
  }), n);
  async function drag(from, to, steps = 8) {
    await finger("pointerdown", ...from);
    await frames();
    for (let i = 1; i <= steps; i++) {
      await finger("pointermove", from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps);
      await frames(1);
    }
  }

  test("starts on a tap, renders straight into the page, and shows a picture", async () => {
    const info = await page.evaluate(() => {
      const viz = window.__smudge.viz;
      const gl = viz.gl;
      viz.render(); // read back in the same task as the drawing
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let lit = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 30) lit++;
      return { direct: viz.direct, lit: lit / (w * h) };
    });
    expect(info.direct).toBe(true);
    expect(info.lit).toBeGreaterThan(0.01);
    expect(page.errors).toEqual([]);
  });

  test("dragging right moves the liquid right, under the finger", async () => {
    await drag([100, 420], [250, 420]);
    const under = await flow(250, 420);
    const far = await flow(250, 100);
    await finger("pointerup", 250, 420);
    expect(under.u).toBeGreaterThan(0.001);
    expect(Math.abs(under.v)).toBeLessThan(under.u / 3);
    expect(Math.abs(far.u)).toBeLessThan(under.u / 10);
  });

  test("dragging up moves the liquid up (no upside-down screen)", async () => {
    await frames(30); // let the last stroke calm a little
    await drag([195, 650], [195, 450]);
    const under = await flow(195, 450);
    await finger("pointerup", 195, 450);
    expect(under.v).toBeGreaterThan(0.001);
    expect(Math.abs(under.u)).toBeLessThan(under.v / 3);
  });

  test("the liquid keeps flowing after the finger lets go", async () => {
    await drag([100, 300], [250, 300]);
    await finger("pointerup", 250, 300);
    await frames(2);
    const after = await flow(250, 300);
    expect(after.u).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.__smudge.viz.renderer.touch.moving)).toBe(true);
  });

  const doubleTap = () => page.evaluate(() => {
    const c = document.getElementById("canvas");
    const send = (type) => c.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: "touch", clientX: 200, clientY: 500, bubbles: true }));
    send("pointerdown"); send("pointerup"); send("pointerdown"); send("pointerup");
  });

  test("a double-tap goes to the next visual", async () => {
    const before = await page.evaluate(() => window.__smudge.current);
    await doubleTap();
    expect(await page.evaluate(() => window.__smudge.current)).not.toBe(before);
  });

  // The buttons fade away while you play; wait until they are back.
  const clickButton = async (sel) => {
    await page.waitForFunction(() => !document.body.classList.contains("quiet"), { timeout: 5000 });
    await page.click(sel);
  };

  test("the lock stays on one visual, also after reopening", async () => {
    await clickButton("#lock");
    expect(await page.$eval("#lock", (e) => e.classList.contains("on"))).toBe(true);
    const locked = await page.evaluate(() => window.__smudge.current);
    await wait(400); // not a double-tap with the lock tap
    await doubleTap();
    expect(await page.evaluate(() => window.__smudge.current)).toBe(locked);
    expect(await page.evaluate(() => localStorage.getItem("smudge-lock"))).toBe(locked);

    await page.reload();
    await page.waitForFunction(() => document.getElementById("state").textContent === "tap to start");
    await page.click("#start");
    await page.waitForFunction(() => window.__smudge.current);
    expect(await page.evaluate(() => window.__smudge.current)).toBe(locked);

    await clickButton("#lock"); // unlock again
    expect(await page.evaluate(() => localStorage.getItem("smudge-lock"))).toBeNull();
    expect(page.errors).toEqual([]);
  });
});

describe("the visualizer page", () => {
  let page;

  beforeAll(async () => {
    page = await open("nature.html", { width: 1280, height: 720 });
    await page.waitForFunction(() => window.__nature);
    // A song: 20 s of kick drums at 120 BPM, as a .wav file "picked" from the computer.
    await page.evaluate(async () => {
      const rate = 22050, n = rate * 20;
      const pcm = new Int16Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / rate, ago = t % 0.5;
        pcm[i] = 12000 * Math.exp(-ago / 0.08) * Math.sin(2 * Math.PI * 60 * ago) + 800 * Math.sin(2 * Math.PI * 440 * t);
      }
      const head = new DataView(new ArrayBuffer(44));
      const text = (o, s) => [...s].forEach((c, i) => head.setUint8(o + i, c.charCodeAt(0)));
      text(0, "RIFF"); head.setUint32(4, 36 + n * 2, true); text(8, "WAVEfmt ");
      head.setUint32(16, 16, true); head.setUint16(20, 1, true); head.setUint16(22, 1, true);
      head.setUint32(24, rate, true); head.setUint32(28, rate * 2, true); head.setUint16(32, 2, true);
      head.setUint16(34, 16, true); text(36, "data"); head.setUint32(40, n * 2, true);
      const file = new File([head, pcm], "kicks.wav", { type: "audio/wav" });
      await window.__nature.app.sources.playFiles([file]);
    });
    await page.waitForFunction(() => window.__nature.current && window.__nature.meta);
  });
  afterAll(() => page.close());

  test("plays a file and shows a preset", async () => {
    expect(await page.$eval("#status", (e) => e.textContent)).toBe("Playing kicks.wav");
    expect(await page.$eval("#startOverlay", (e) => e.classList.contains("hidden"))).toBe(true);
    expect(page.errors).toEqual([]);
  });

  test("a line about the moon brings a moon preset", async () => {
    await page.evaluate(() => {
      const lyrics = document.getElementById("lyrics");
      lyrics.value = "[00:00.00]I watch the moon rise\n[00:04.00]a pale moon over the bay\n[00:30.00]and then the fire";
      window.__nature.analyse();
      const { app } = window.__nature;
      app.lyrics.setSongStart(app.audioContext.currentTime);
      app.director.changeNow();
    });
    await page.waitForFunction(() => {
      const n = window.__nature;
      return n.meta[n.current.name] && n.meta[n.current.name].t.includes("orb");
    }, { timeout: 5000 });
    expect(await page.$eval("#autoOut", (e) => e.textContent)).toContain("moon");
  });

  test("the colours follow the mood of the lyrics, unless you pick one", async () => {
    const mood = (text) => page.evaluate((t) => {
      document.getElementById("lyrics").value = t;
      window.__nature.analyse();
      window.__nature.app.colors.update();
      return window.__nature.app.colors.current();
    }, text);
    await page.select("#colors", "auto");
    expect(await mood("I'm crying alone tonight, tears like rain, I miss you")).toBe("moonlight");
    expect(await mood("dancing in the sun, so happy, we feel alive and free")).toBe("sunset");
    await page.select("#colors", "forest");
    expect(await mood("tears and rain, so sad")).toBe("forest");
    expect(await page.evaluate(() => localStorage.getItem("bc-colors"))).toBe("forest");
    await page.select("#colors", "auto");
  });

  test("the nature scenes follow the music when picked", async () => {
    await page.evaluate(() => document.querySelector("input[name=mode][value=auto]").click());
    await page.waitForFunction(() => {
      const n = window.__nature;
      return n.current && n.current.scene && n.app.stage.natureKeys.includes(n.current.scene);
    }, { timeout: 5000 });
  });

  test("your own image goes through the effects, and → changes the effect", async () => {
    const input = await page.$("#imageFile");
    await input.uploadFile(path.resolve("examples/icons/smudge-192.png"));
    await page.waitForFunction(() => window.__nature.current && window.__nature.current.scene === "video", { timeout: 5000 });
    expect(await page.$eval("#videoStyle", (e) => e.value)).toBe("kaleido");
    const before = await page.evaluate(() => window.__nature.current.style);
    await page.evaluate(() => document.getElementById("nextBtn").click());
    await page.waitForFunction((b) => window.__nature.current.style !== b, { timeout: 5000 }, before);
    await page.evaluate(() => document.getElementById("videoStop").click());
    expect(await page.$eval("input[name=mode][value=classic]", (e) => e.checked)).toBe(true);
    expect(page.errors).toEqual([]);
  });
});
