import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const main = new URL("../gen/android/app/src/main/", import.meta.url);
const manifest = new URL("AndroidManifest.xml", main);
const xml = readFileSync(manifest, "utf8");
const activity = /<activity\b[^>]*android:name="\.MainActivity"[^>]*>[\s\S]*?<\/activity>/;
if (!activity.test(xml)) throw new Error("Cannot locate the Tauri launcher activity");

const filters = `
            <!-- Shahsavar Open With -->
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:scheme="content" />
                <data android:mimeType="text/markdown" />
                <data android:mimeType="text/x-markdown" />
                <data android:mimeType="application/markdown" />
                <data android:mimeType="application/x-markdown" />
                <data android:mimeType="text/plain" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:scheme="content" android:host="*" android:mimeType="application/octet-stream" />
                <data android:pathPattern=".*\\\\.md" />
                <data android:pathPattern=".*\\\\.markdown" />
            </intent-filter>
        `;
if (!xml.includes("<!-- Shahsavar Open With -->")) {
  writeFileSync(manifest, xml.replace(activity, block => block.replace("</activity>", filters + "</activity>")));
}
const dest = new URL("java/ir/markdownreader/openwith/", main);
mkdirSync(dest, { recursive: true });
copyFileSync(new URL("./MarkdownPlugin.kt", import.meta.url), new URL("MarkdownPlugin.kt", dest));
