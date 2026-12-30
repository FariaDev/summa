<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/release-assets/v1.5.0/banner-readme-en-escuro.png">
    <img src="docs/release-assets/v1.5.0/banner-readme-en-claro.png" alt="Summa: the brush integral next to the name, the English tagline and the app window" width="960">
  </picture>
</p>

<p align="center"><a href="README.md">Português</a> · <b>English</b></p>

# Summa

Study with your PDFs and a tutor that reads what you write. Summa is a free, open-source local app for macOS, Windows, and Linux: the tutor cites the page in your PDFs, and you work by hand in [Xournal++](https://xournalpp.github.io/), another writing app, or on paper. Summa has no ink canvas and never edits your PDFs.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/release-assets/v1.5.0/app-escuro-en.png">
    <img src="docs/release-assets/v1.5.0/app-claro-en.png" alt="Summa with the derivatives problem set and the formula sheet side by side and the tutor on the right, pointing at the wrong term of the derivative" width="1200">
  </picture>
</p>

## Install

Download the latest 2.x version from the [website](https://fariadev.github.io/summa/en/) or from the [releases page](https://github.com/FariaDev/summa/releases). No Node or npm needed; on macOS and Windows, you don’t need a terminal either.

- **macOS** (Apple Silicon): open `Summa-X.Y.Z.dmg` and drag **Summa** to **Applications**.
- **Windows**: open `Summa-Setup-X.Y.Z.exe` (no administrator needed; if Microsoft Edge WebView2 is missing, the installer downloads it).
- **Linux** (x86_64): see [Linux (AppImage)](#linux-appimage).

### First launch

The installer is not yet signed by Apple or Microsoft, so your system warns you the first time you open it. That is normal for unsigned apps.

**macOS** (**“Summa” Not Opened** warning):

1. Open Summa from **Applications** or Launchpad and click **Done**.
2. Go to **System Settings → Privacy & Security**, scroll to **Security**, and click **Open Anyway**.
3. Confirm and, if asked, enter your Mac password.

Up to macOS 14, right-clicking **Summa** and choosing **Open** also works.

**Windows** (blue “Windows protected your PC” SmartScreen warning): click **More info**, then **Run anyway**.

On first launch, Summa walks through five steps, one at a time: **Course**, **PDFs** (a folder with subfolders or loose files), **Tutor** (OpenCode’s free models, another service, or **Continue without a tutor**), **Writing** (Xournal++, another app on macOS and Windows, paper, or **Decide later**), and **Ready**, with the notes folder (an Obsidian vault appears only as an option, never the default). The course is only created when you click **Create the course**; **Study without a course** opens the Explore tab. Your account stays in OpenCode, not in Summa.

On a Mac, **Check** needs the **Screen Recording** permission (**System Settings → Privacy & Security**). Summa captures only the writing app’s window, and only when you use Check. After allowing it, reopen Summa.

### Linux (AppImage)

Requires an x86_64 computer and a terminal. Install FUSE (`sudo apt install libfuse2` on Ubuntu 22.04; `sudo apt install libfuse2t64` on 24.04 and later), download `Summa-X.Y.Z-x86_64.AppImage`, and run (replace `~/Downloads` if your browser saved it elsewhere):

```sh
mkdir -p ~/Applications
mv ~/Downloads/Summa-*-x86_64.AppImage ~/Applications/
chmod +x ~/Applications/Summa-*-x86_64.AppImage
~/Applications/Summa-*-x86_64.AppImage
```

On launch, Summa adds its menu entry and icon (if you move the file later, open it again to update the shortcut). Without FUSE, run it with `--appimage-extract-and-run`. Your studies live outside the AppImage, in the user data folder, and updates replace the same file, so the folder must be writable without `sudo`. Check comes to Linux with Ambitus, the Xournal++ build made for Summa, coming soon; until then, use Phone photo or attach a screenshot with the + button.

### Updating

After installing, update in **Settings → About → Update and restart**. Even without an Apple or Microsoft signature on the installer, Summa checks each update before installing it. What changed in each version is in [Releases](https://github.com/FariaDev/summa/releases) and the [CHANGELOG](CHANGELOG.md) (in Portuguese).

## What it does

**Day to day**

- **Two independent PDF readers** with search, outline, and bookmarks. The tutor cites “File.pdf, p. N”, and clicking opens the page.
- **A tutor** that points to the mistake. Ask for a hint, the next step, or the full solution; it only holds the answer back in practice exams, quizzes, and book exercises.
- **Check** sends your writing app window to the tutor on macOS and Windows (coming soon to Linux, with Ambitus). **Phone photo** opens a page on the same network via QR code and receives photos in order; attached images can be rotated, cropped, and enhanced before sending.
- **Included:** the line under the message box shows the open PDFs and the question sent with your message, with the model next to it; attachments appear in the message box itself. Messages written while the tutor replies wait in a queue.
- **Sessions** per course, with search; a **side chat** for a separate question, **full screen**, and **mini mode** (the tutor in a small window, always on top of Xournal++).
- **Figures, charts, and interactive activities** offline in the session, plus GeoGebra and a numeric calculator.

**Across the week**

- **Books:** holds books and papers (including arXiv, by link or number). Reading reveals the page step by step, the tutor only reads as far as you have, exercises have hints, and the answer opens only after your first attempt. Quick checks and chapter tests send mistakes to the Notebook. **Read as text** shows the page as flowing text, with figures and formulas cropped from the PDF.
- **Notebook:** what you saved comes back in **Review today**, and notes are editable in place.
- **Plan:** tasks linked to a PDF page and **PDF annotations** per course.
- **Statistics:** study time and blocks, the Notebook over the period, and Check attempts per exercise.
- **PDF from the tutor:** problem set, course notes, summary, practice exam, and formula sheet, with an A4 preview and a review step before saving.
- **Explore tab:** study without a course; **Create a course** moves the session and its PDFs into a new tab.

**Also:** **Search** (⌘K / Ctrl+K), the **Summa guide** (⌘/ / Ctrl+/), and interface and tutor in **English or Portuguese**.

## Tutor and models

Summa runs the tutor on **OpenCode 2.4.6** and downloads its own copy when you pick a tutor, if none is installed. OpenCode Zen’s free models don’t charge, but they require an OpenCode account, and the site may ask for a card. ChatGPT, Grok, OpenCode Go, and other services sign in with your existing account, under **Settings → Tutor**. Setup steps are on the [website](https://fariadev.github.io/summa/en/#conectar).

**Privacy:** your PDFs, sessions, and Notebook stay on your computer, with no cloud account and no telemetry. When used, the OpenCode Zen free-model key is encrypted in the system keychain. To answer, the tutor reads the pages it needs and sends that excerpt, your message, and any attachments to the model you chose.

## Settings

In **Settings** (⌘, / Ctrl+,), you can adjust courses and folders, one or two readers (names and starting PDF), visible features, light or dark theme, accent colors, **Reading and access**, the app Check captures, and **Search handwriting** (for Ambitus, coming soon). To customize with an agent: [`docs/agents/customizar.md`](docs/agents/customizar.md) and [`desk/config.example.json`](desk/config.example.json).

## Problems

**Report a problem** (in **Settings → About** or **Search**) builds a report without keys, sessions, course names, or PDF names, along with a ready prompt for an agent and a prefilled issue in the public [`FariaDev/summa`](https://github.com/FariaDev/summa) repository for you to review before submitting.

## Development

The app is built with Tauri 2 and needs Node **22.18.0+** and stable Rust to build from source. Requirements, commands, and tests: [`desk/SETUP.md`](desk/SETUP.md) (an agent can also follow it to set up the computer). Rules and checks: [`AGENTS.md`](AGENTS.md). Most project docs are in Portuguese. The website lives in `site/`, and the screenshots and banner in this README come from scripts with made-up material ([`docs/release-assets/v1.5.0/LEIA.md`](docs/release-assets/v1.5.0/LEIA.md)).

## Credits

- **Lucas Faria**, author

[GPL-3.0-only](LICENSE) as of version 1.5.0; earlier releases stay under MIT. Third-party components and their licenses: [NOTICE.md](NOTICE.md).
