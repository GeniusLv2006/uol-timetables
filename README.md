# UoL Timetable Converter

[![CI](https://github.com/GeniusLv2006/uol-timetables/actions/workflows/ci.yml/badge.svg)](https://github.com/GeniusLv2006/uol-timetables/actions/workflows/ci.yml)
[![License: AGPL-3.0-only](https://img.shields.io/badge/license-AGPL--3.0--only-blue.svg)](LICENSE)

**English** | [简体中文](README.zh-CN.md)

Turn your University of Liverpool **My Timetable** into a calendar file you can add to Google Calendar, Apple Calendar, Outlook, or any other calendar app.

**Use it here: <https://timetables.xjtlu.uk>**

Everything happens in your own browser. Your timetable is never uploaded, and you do not need to install anything or create an account.

![The UoL Timetable Converter home page: three steps on the left and an example week of classes on the right](docs/images/home.png)

> [!IMPORTANT]
> This is an **unofficial, independent tool**. It is not affiliated with, endorsed by, or operated by the University of Liverpool or Xi’an Jiaotong-Liverpool University (XJTLU). The `xjtlu.uk` domain is privately registered and is not a university website. My Timetable remains the authoritative source: always check important sessions there.

## What it does

- **Copies your timetable in one click** with a bookmark you save once.
- **Creates an `.ics` calendar file** with the right dates, times, rooms, and teaching weeks, including the change between British Summer Time and Greenwich Mean Time.
- **Lets you personalise the calendar** before you export it: event titles, module nicknames, reminders, which sessions to include, and whether to split it into one calendar per module.
- **Shows your weeks before you download**, so you can check dates and rooms week by week.
- **Warns you about problems** such as duplicate or clashing sessions.

![The converter with sample data loaded: the download options on the left and week 2 of the sample timetable on the right, with one class opened to show its details](docs/images/converter.png)

## How to use it

It is easiest on a computer, using Chrome, Edge, Firefox, or Safari.

### 1. Save the extractor (once)

Open <https://timetables.xjtlu.uk> and drag the **Copy UoL Timetable** button to your browser’s bookmarks bar.

If your bookmarks bar is hidden, show it first (`Ctrl+Shift+B` on Windows and Linux, `Cmd+Shift+B` on Mac). If dragging does not work, click **Copy the code instead**, create a new bookmark by hand, and paste the copied code as its URL or address.

### 2. Copy your timetable

1. Open [Semester 1](https://timetables.liverpool.ac.uk/mytimetable/semester?semester=1) or [Semester 2](https://timetables.liverpool.ac.uk/mytimetable/semester?semester=2) in My Timetable and sign in.
2. Check that the page shows the whole semester. If it shows a single week, click **View Semester 1** or **View Semester 2** in the lower-left menu.
3. Click the **Copy UoL Timetable** bookmark. A message confirms that your timetable was copied.

If your browser blocks clipboard access, the timetable is downloaded as a `.json` file instead.

### 3. Paste it into the converter

Go back to <https://timetables.xjtlu.uk> and click **Paste timetable** (or press `Ctrl+V` or `Cmd+V` anywhere on the page), or drop the downloaded `.json` file onto the page. Look through a few weeks in the preview, choose your options, click **Download calendar**, and confirm. A `.ics` calendar file is downloaded.

### 4. Add the calendar file to your calendar app

We recommend importing into a **new, separate calendar** (for example “Semester 1”). If your timetable changes later, you can then delete that calendar and import a fresh file without touching your other events.

| App | How to import |
| --- | --- |
| Google Calendar | On a computer, open **Settings → Import & export → Import**, choose the `.ics` file and the calendar to add it to. |
| Apple Calendar (Mac) | **File → Import**, then choose the `.ics` file. |
| iPhone or iPad | iOS cannot import a downloaded `.ics` file from Files. Create a new calendar in the Calendar app, email the file to yourself, open the attachment in Mail, and add its events. |
| Outlook | In Outlook on the web, choose **Add calendar → Upload from file**. In the desktop app, open the `.ics` file. |

## Your privacy

- Your timetable, calendar files, and saved settings stay in your browser. They are never sent to this website or anyone else.
- The extractor only reads the timetable shown on the page. It never reads your password, cookies, or login.
- The website uses Cloudflare Web Analytics to count visits. It does not use tracking cookies and never sees your timetable. You can turn it off from the **Privacy** link at the bottom of the page.

## Common questions

### Why does the bookmark say “No timetable table was found on this page”?

Make sure you are on the My Timetable page showing a whole semester (step 2 above), not the login page or the menu.

### Why are the dates a week out, or sessions after Easter wrong?

The converter works out dates from the semester’s first teaching Monday (“Week One”). Semester 2 week numbers count teaching weeks only, so the converter also needs to know where the Easter break falls: sessions after it are moved later by the length of the break. Both are built in for the semesters listed in the [JSON format notes](docs/timetable-json.md#how-dates-are-worked-out).

For any other semester, open **More options** and then **Weeks and breaks**. Set **Week One Monday**, and for Semester 2 fill in **Break after week** and **Break length in weeks**. Then check a session before and after Easter against My Timetable.

### How do I update my calendar after my timetable changes?

The exported calendar is a snapshot and does not update by itself. To update it:

1. Copy your timetable again and export a new file.
2. Delete the old calendar in your calendar app.
3. Import the new file.

### Why are all events an hour out?

Check the timezone in **More options**, under **Weeks and breaks**. It should normally be `Europe/London`, and your calendar app will show the times in your own timezone.

### Can I use it on my phone?

Saving a bookmarklet on a phone is fiddly, so a computer is recommended. Once you have the `.ics` file, you can import it on any device.

### How do I report a problem?

Please [open an issue](https://github.com/GeniusLv2006/uol-timetables/issues/new/choose). Do not attach your real timetable, because it contains your personal schedule; describe the problem or use made-up data instead.

## Personalisation options

Once your timetable is loaded, the **Download** step offers the most common choices: event titles, a reminder, and whether to make one calendar or one per module or session type. The week view updates as you change them.

**More options**, below the week view, has the rest:

- **Calendar**: calendar name, file name, description, suggested colour, and repeating or separate events.
- **Short names**: module nicknames, how locations are written, and shorter room names.
- **Event notes**: what appears in each event’s notes, and in what order.
- **Weeks and breaks**: Week One, timezone, the Easter break, first and last day, which teaching weeks to include, and reading week.
- **Classes to include**: which kinds of sessions (lectures, workshops, and so on) and which individual classes to keep.
- **Saved settings**: save these choices in your browser and reuse them next semester. Saved settings keep your style choices; dates always come from the timetable you load.

## Command-line converter

If you prefer a terminal, `convert_to_ical.py` turns the copied JSON into the same calendar file as the website’s default settings. It needs only Python 3:

```bash
python3 convert_to_ical.py timetable.json timetable.ics
```

Unlike the website, the script does not know Week One dates, so the JSON must include `weekOneMonday`, and it only supports the `Europe/London` timezone. See [the JSON format](docs/timetable-json.md) for details.

## For developers

```bash
npm install
npm run dev    # local preview
npm run check  # tests, build, and deployment dry run
```

- [Contributing guide](CONTRIBUTING.md): setup, project structure, and conventions.
- [Maintenance guide](docs/MAINTAINING.md): yearly date updates, deployment, and Cloudflare settings.
- [Timetable JSON format](docs/timetable-json.md): the data the extractor produces and the converter accepts.
- [Security policy](SECURITY.md): how to report a vulnerability.

The website is plain HTML, CSS, and JavaScript with no runtime dependencies or server, and is hosted on Cloudflare Workers Static Assets.

## License

Copyright © 2026 Tingkai Lyu.

This project is licensed under the [GNU Affero General Public License v3.0 only](LICENSE) (`AGPL-3.0-only`). You may use, study, change, and share it. If you distribute a modified version, or run one as a website or other network service, you must make its complete source code available to its users under the same licence.

The licence covers the code, not the project name or the production domain.
