<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/release-assets/v1.5.0/banner-readme-en-escuro.png">
    <img src="docs/release-assets/v1.5.0/banner-readme-en-claro.png" alt="Summa: the brush integral next to the name, the English tagline and the app window" width="960">
  </picture>
</p>

<p align="center"><a href="README.md">Português</a> · <b>English</b></p>

# Summa

Study with your PDFs and a tutor that reads what you write. Summa is a local app for macOS, Windows, and Linux: your problem set and formula sheet stay open side by side, the tutor cites the page in your PDFs, and you keep working by hand in [Xournal++](https://xournalpp.github.io/), in Ambitus (its Summa-ready build), in another writing app, or on paper. Summa has no ink canvas and never edits your PDFs.

```
Summa                                   Xournal++, Ambitus or paper
  problem set + formula sheet (PDF)       handwriting
  tutor (OpenCode)                        your attempt
  Books, Notebook, Plan, calculator       → Check sends the page to the tutor
```

Free, open source (GPL-3.0), with no cloud account and no telemetry. The name is the same in both languages: **Summa**.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/release-assets/v1.5.0/app-escuro-en.png">
    <img src="docs/release-assets/v1.5.0/app-claro-en.png" alt="Summa with the derivatives problem set and the formula sheet side by side and the tutor on the right, pointing at the wrong term of the derivative" width="1200">
  </picture>
</p>

## Install

Download the installer from the [website](https://fariadev.github.io/summa/en/) or from the [releases page](https://github.com/FariaDev/summa/releases), picking the latest 2.x version. No Node, npm or terminal needed.

- **macOS** (Apple Silicon): open `Summa-X.Y.Z.dmg` and drag **Summa** to **Applications**.
- **Windows**: open `Summa-Setup-X.Y.Z.exe`. No administrator needed. If Microsoft Edge WebView2 is missing, the installer downloads it.
- **Linux** (x86_64): see [Linux (AppImage)](#linux-appimage).

After that, signed updates arrive in **Settings → About → Update and restart**.

### First launch

The installer is not yet signed (Windows) or notarized (macOS), so the system warns once, on the first launch. It is the default warning for apps without a certificate, not a defect.

**macOS** (“Summa Not Opened” or “cannot verify the developer”):

1. Open Summa from Launchpad or Applications. When the warning appears, click **Done**.
2. Go to **System Settings → Privacy & Security**, scroll to **Security** and click **Open Anyway**.
3. Confirm and, if asked, enter your Mac password.

Up to macOS 14, right-clicking **Summa** and choosing **Open** also works.

**Windows** (blue “Windows protected your PC” screen, from SmartScreen): click **More info**, then **Run anyway**.

On first launch, Summa opens full-screen and walks through five steps, one at a time: **Course** (name, shape, and color), **PDFs** (a folder or PDFs dropped onto the window; subfolders count), **Tutor** (OpenCode’s free models, ChatGPT, Grok, another service, or **Continue without a tutor**), **Writing** (Xournal++, another program, paper, or **Decide later**), and **Ready**, which shows the summary and notes folder (an Obsidian vault appears as an option, never the default). The course is only created when you click **Create the course** at the last step. You can also choose **Study without a course** to open the Explore tab without creating one. Your account stays in OpenCode, not in Summa.

On a Mac, **Check** needs the **Screen Recording** permission (**System Settings → Privacy & Security**). Summa captures only the writing app’s window, and only when you use Check. After allowing it, reopen Summa.

### Linux (AppImage)

These steps use a terminal, on an x86_64 computer. On Ubuntu 22.04 or newer, first install `libfuse2` (or `libfuse2t64` on recent releases). Download `Summa-X.Y.Z-x86_64.AppImage` to the `~/Applications` folder and run:

```sh
chmod +x ~/Applications/Summa-*.AppImage
~/Applications/Summa-*.AppImage
```

On launch, Summa creates its menu entry and icon; if you move the file, open it again to update the shortcut. Without FUSE, open it with `--appimage-extract-and-run`. Your studies live outside the AppImage, in the user data folder. Updating from About replaces the same file, so its folder must be writable without sudo. On Linux, Check works only with [Ambitus](https://github.com/FariaDev/ambitus).

## What it does

**Day to day**

- **Two independent PDF readers** with search, outline, and bookmarks. The tutor cites “File.pdf, p. N”, and clicking opens the page.
- **A tutor** that points to the mistake and cites your PDFs. Ask for a hint, the next step, or the full solution; it only holds the answer back in practice exams, quizzes, and book exercises.
- **Check** captures your writing app window and sends it to the tutor; with Ambitus, it sends the open page directly. **Phone photo** shows a QR code that opens a page on the same network, and photos arrive in the order you send them. Attached images can be rotated, cropped, and enhanced before sending.
- **Included:** the line under the message box shows what goes with your message (the open page of each reader and attachments), with the tutor model next to it. Messages written while the tutor replies wait in a queue.
- **Sessions** per course, in a searchable list; a **side chat** for a separate question, **full screen**, and **mini mode** (the tutor in a small window, always on top of Xournal++).
- **Figures, charts, and interactive activities** in the session, working offline. GeoGebra when you need it, with an optional offline pack, and a numeric calculator.

**Across the week**

- **Books:** the bookshelf holds books and papers (arXiv too, by link or number). Reading reveals the page step by step, the book tutor only reads as far as you have, exercises come with hints, and the book’s answer only opens after your first attempt. A quick check before you continue and the chapter test send mistakes to the Notebook. **Read as text** shows the page as flowing text, with figures and formulas cropped from the PDF.
- **Notebook:** what you saved comes back in **Review today**; notes are editable in place.
- A study **Plan**, with tasks linked to a PDF page, and **Annotations** per course.
- **Statistics:** study time and blocks, the Notebook over the period and Check attempts per exercise.
- **PDF from the tutor:** problem set, course notes, summary, practice exam, and formula sheet, with an A4 preview and a review step before saving.
- An **Explore** tab for studying without a course; **Create a course** moves the session and its PDFs into a new tab.

**Also:** **Search** (⌘K / Ctrl+K), the **Summa guide** (⌘/ / Ctrl+/), Accessibility in Settings, interface and tutor in **English or Portuguese**, light or dark theme, and accent colors.

**Not included:** ink canvas, PDF editing, telemetry, cloud account. The OpenCode Zen free-model key, when used, is encrypted with the system keychain.

## Tutor and models

Summa runs the tutor on **OpenCode** and downloads its own copy on first launch if none is installed. OpenCode Zen’s free models don’t charge for use, but they need an OpenCode account, and the site may ask for a card. ChatGPT, Grok, OpenCode Go, and other services sign in with the account you already have, under **Settings → Tutor**. The version used is **OpenCode 2.4.6**. The steps for each are on the [website](https://fariadev.github.io/summa/en/#conectar).

To answer, the tutor reads the pages it needs and sends that excerpt to the model you chose. Your PDFs, sessions, and Notebook stay in a folder on your computer.

## From source

You need Node **22.18.0+** and stable Rust. The other requirements, the commands and the tests are in [`desk/SETUP.md`](desk/SETUP.md) (in Portuguese), which an agent can also follow to set up the computer.

## Updating

**Settings → About → Update and restart**. What changed in each version is in the [Releases](https://github.com/FariaDev/summa/releases) and in the [CHANGELOG](CHANGELOG.md) (in Portuguese).

If you cloned the old repository (`mesa-de-estudos`), reinstall once from Summa; the 1.3.0 release there says so.

## Settings

**Settings** (⌘, / Ctrl+,): courses and folders, readers (one or two, their names and the starting PDF), visible features, appearance, accessibility, the app that Check captures and the Ambitus handwriting reading. To customize with an agent: [`docs/agents/customizar.md`](docs/agents/customizar.md) and [`desk/config.example.json`](desk/config.example.json).

## Problems

**Report a problem** (in **Settings → About** or in **Search**) builds a clean report with no keys, sessions, course names, or PDF names, plus a ready prompt for an agent and a prefilled issue in the public repository [`FariaDev/summa`](https://github.com/FariaDev/summa) for you to review before submitting.

## Development

The app is built with Tauri 2; how to build and test it is in [`desk/SETUP.md`](desk/SETUP.md). The website lives in `site/`. Gates and rules: [`AGENTS.md`](AGENTS.md). Most project docs are in Portuguese.

The captures and banner in this README come from scripts, with made-up material: [`docs/release-assets/v1.5.0/LEIA.md`](docs/release-assets/v1.5.0/LEIA.md) (in Portuguese).

## Credits

- **Lucas Faria**, author

[GPL-3.0-only](LICENSE) as of version 1.5.0; earlier releases stay under MIT. Third-party components and their licenses: [NOTICE.md](NOTICE.md).
