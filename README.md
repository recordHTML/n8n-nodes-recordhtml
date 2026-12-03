# n8n-nodes-recordhtml

This is an n8n community node. It lets you use [RecordHTML](https://recordhtml.com/n8n?utm_source=n8n&utm_medium=community-node) in your n8n workflows.

RecordHTML records web pages, HTML and HTML5 ads in a real Chrome browser and turns them into MP4, WebM, MOV or GIF video at an exact size, frame rate and length. Give it a URL, or HTML that your workflow wrote, and get a video file back.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/n8n-community-license/) workflow automation platform.

[Installation](#installation)  
[Operations](#operations)  
[Credentials](#credentials)  
[Compatibility](#compatibility)  
[Usage](#usage)  
[Example workflows](#example-workflows)  
[Resources](#resources)  
[Version history](#version-history)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation. The package name is `n8n-nodes-recordhtml`.

## Operations

### RecordHTML

| Resource  | Operation | What it does                                                                                          |
| --------- | --------- | ----------------------------------------------------------------------------------------------------- |
| Recording | Create    | Records a web page or your own HTML as MP4, WebM, MOV or GIF. Can wait for the video and download it. |
| Recording | Get       | Retrieves a recording with a fresh link to its video. Can wait for one that is still in progress.     |
| Recording | Get Many  | Lists the recordings of the account, newest first, optionally by status.                              |
| Recording | Download  | Fetches the finished video file as binary data.                                                       |
| Recording | Delete    | Deletes the stored video.                                                                             |
| Recording | Estimate  | Checks a recording and what it would cost in credits, without recording anything.                     |
| Account   | Get       | Retrieves the credits left, the plan and the limits of the account.                                   |

The node can also be used as a tool by an AI Agent node.

### RecordHTML Trigger

Starts a workflow when a recording of the account is **ready** or **did not finish**, whether it was made in n8n, in the web app, through the API or by an AI assistant. It can add the video file to its output.

The trigger registers a webhook with RecordHTML when the workflow is activated and removes it when the workflow is deactivated. Every delivery is signed, and the node only accepts deliveries with a valid, recent signature.

## Credentials

1. [Create a RecordHTML account](https://recordhtml.com/sign-up?utm_source=n8n&utm_medium=community-node). Every account gets free credits each month, with no card.
2. Open **API keys** in your account settings (`https://recordhtml.com/settings/api`) and create a key. It is shown once.
3. In n8n, create a **RecordHTML API** credential and paste the key into **API Key**. Leave **API URL** as it is.

A key acts as your account: recordings made from n8n use the same credits and limits as the web app, and they appear in the same list.

## Compatibility

Built and tested against n8n 2.x (`n8n-workflow` 3.x). The nodes use no dependencies beyond n8n itself.

The trigger needs RecordHTML to reach your n8n instance from the internet over https. On a local n8n without a public address, use the RecordHTML node with **Wait for Completion** instead.

## Usage

### Record a page or HTML

Choose **Web Page** and enter a public URL, or choose **HTML** and pass the page itself, for example the output of an AI node or an HTML template node. HTML is one complete page of up to 2 MB with its CSS and JavaScript inline; load images, fonts and video from public URLs.

Set the **Width** and **Height** of the browser window (even numbers), the **Duration** and the **Format**. Everything else is under **Options**: frame rate, transparent background, sound, a file size limit, crop, output size, clicks for pages that wait for a Play button, and more.

### Wait, or continue right away

With **Wait for Completion** on (the default), the node returns when the video is ready, and **Download Video** adds the file to the output for nodes that upload or send files. With several input items, the recordings run side by side on RecordHTML and the node waits for all of them. An account records a few at a time; the node waits for a free slot instead of failing.

For long recordings, turn **Wait for Completion** off and continue in a second workflow that starts with the **RecordHTML Trigger**.

### Exact timing

A page can mark where its video starts and ends by calling `trim_start()` and `trim_end()`, which RecordHTML defines on every page it records:

```js
if (typeof window.trim_start === 'function') window.trim_start();
// start the animation
// ...in its completion callback:
if (typeof window.trim_end === 'function') window.trim_end();
```

The video is then exactly the animation, with no loading screen before it and no idle frames after.

### Credits

A recording of up to 60 seconds at up to 1920×1080 pixels uses one credit. A recording that does not finish gives its credits back. Use **Estimate** to see the cost first and **Account: Get** to watch the balance, for example to send yourself a message when it runs low. Plans and credit packs are on the [pricing page](https://recordhtml.com/pricing?utm_source=n8n&utm_medium=community-node).

### Running a node again

Set **Idempotency Key** under **Run Options** to a text that is unique to each recording, such as `{{ $execution.id }}-{{ $itemIndex }}`. Running the node again with the same key returns the recording it already made instead of recording and charging again.

## Example workflows

Import these from the [`examples`](./examples) folder (in n8n: **Import from File**):

- [`record-web-page-to-mp4.json`](./examples/record-web-page-to-mp4.json): record a URL and get the MP4 as a file.
- [`personalized-videos-from-html.json`](./examples/personalized-videos-from-html.json): fill an HTML template once per row and record a video for each.
- [`send-finished-recordings.json`](./examples/send-finished-recordings.json): start from the trigger whenever a recording is ready, with the video attached.

## Resources

- [RecordHTML for n8n](https://recordhtml.com/n8n?utm_source=n8n&utm_medium=community-node)
- [RecordHTML API reference](https://recordhtml.com/docs/api)
- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)

## Version history

See [CHANGELOG.md](./CHANGELOG.md).

## License

[MIT](./LICENSE.md)
