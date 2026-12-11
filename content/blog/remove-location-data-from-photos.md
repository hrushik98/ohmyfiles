---
{
  "title": "Remove Location Data From Photos (EXIF GPS)",
  "description": "Photos can carry the exact GPS position where they were taken. See what a photo reveals, remove the location and other EXIF data, and confirm it is gone.",
  "date": "2026-12-11",
  "updated": "2026-12-11",
  "tag": "privacy",
  "tools": ["image-metadata", "image-exif"],
  "faqs": [
    ["Does a screenshot contain GPS location?", "A screenshot is made by the device, not by the camera, so it normally has no GPS tags. It can still show a location in what is on the screen, such as a map or an address."],
    ["Does removing EXIF data reduce photo quality?", "Not for a JPG, PNG or WebP with Output format left on Same as input. Only the metadata is taken out and the picture data is copied byte for byte. Choosing a different output format, or adding an AVIF, BMP or GIF, re-encodes the picture."],
    ["Will the photo still be the right way up?", "Yes. A photo stored sideways keeps its rotation tag, and that tag is the only metadata left. A test photo stored as 400 by 300 with a 'rotate' tag still displayed as an upright 300 by 400 picture."],
    ["Can I remove only the location and keep the date and camera?", "Not with this tool. It removes all embedded metadata together. Use a desktop photo editor if you need to edit single tags."],
    ["Do messaging apps and social networks remove location for me?", "Some do when they recompress a photo, and some do not, especially when a photo is sent as a file. Send one to yourself and check it before you rely on it."],
    ["Can I stop my phone saving location in photos?", "Yes. Turn off location access for the camera app in your phone's privacy settings. Photos you took before that still have their location."]
  ]
}
---

To remove the location from a photo, open [Remove Image Metadata](/image/remove-metadata), add the photo, and download the clean copy.
The copy has the same picture with the GPS position, camera details and dates taken out.
The photo is processed in your browser and is not uploaded.

If you first want to know whether a photo has a location at all, [View Image EXIF](/image/exif) shows it in a few seconds.

## What EXIF is and what the GPS tags reveal

A photo file holds more than the picture.
The camera writes a block of notes into the file called EXIF data.
It is meant to be useful: it lets a gallery sort photos by date and show them on a map.

Typical EXIF tags are:

- the make and model of the camera or phone
- the date and time the photo was taken
- exposure settings such as ISO
- the orientation of the camera
- the software that last saved the file
- the GPS position, if location was switched on for the camera

The GPS tags store latitude and longitude as degrees, minutes and seconds.
That is precise enough to point at a single building.
Some cameras also write altitude and the direction the lens was facing.

One photo of a parcel on your doorstep can give away your home address.
A series of photos gives away a routine: where you are on weekday mornings, where your children go to school, when you are away.
The date and time tags make that worse, because they say when you were there.

None of this is visible when you look at the picture.
It travels with the file whenever the file is copied as it is.

## Check whether a photo contains location data

1. Open [View Image EXIF](/image/exif).
2. Drop the photo on the page or choose it from your device. JPG, PNG, WebP and AVIF are accepted.
3. Press "View Image EXIF".
4. Read the "Preview" box under the result.

If the photo has a position, the report starts with a line that begins with "Location:" and ends with "(this image reveals where it was taken)".
The coordinates are shown as decimal degrees, which you can paste into any map.
You can press "Download" to keep the report as a text file.

I ran it on a test JPG that was written with camera, date and GPS tags.
The report read:

- Location: 17.385000, 78.486667
- Make: OhMyCam
- Model: QA-1000
- Software: FixtureWriter 1.0
- DateTimeOriginal: 2024-03-15 10:20:30
- ISO: 200
- GPSLatitude: 17, 23, 6 with GPSLatitudeRef: N
- GPSLongitude: 78, 29, 12 with GPSLongitudeRef: E

That is everything a stranger would get from the file: where, when, and with which device.

## Remove the location and other metadata

1. Open [Remove Image Metadata](/image/remove-metadata).
2. Add one or more photos. JPG, PNG, WebP, AVIF, BMP and GIF are accepted.
3. Leave "Output format" on "Same as input" to keep the picture exactly as it is, or pick "WebP", "JPG" or "PNG" to convert it as well.
4. Press "Remove Image Metadata".
5. When you see "All done. All yours.", press "Download" or "Save As".

The clean copy gets a new name ending in `-metadata`, for example `photo-exif-metadata.jpg`.
Your original file is not changed, so delete it yourself or keep it somewhere private.
Share the clean copy, not the original.

### How it works, and what happens to the file size

A JPG, PNG or WebP file is a list of labelled blocks.
Some hold the picture, and others hold notes about it.
With "Same as input" the tool copies the picture blocks byte for byte and leaves the notes out: EXIF, GPS, XMP, IPTC, comments, embedded thumbnails and anything stored after the end of the picture.
The picture is not decoded and saved again, so its quality cannot change and the file cannot grow.

Two things are kept on purpose.
The colour profile stays, so colours look the same.
A photo stored sideways keeps its rotation tag and nothing else, so it still displays upright.

My 934.0 KB test JPG, 1600 by 1200 pixels, came out as a 933.7 KB JPG, 282 bytes smaller.
The result line read "Picture data untouched".
If you want a smaller file, run the clean copy through Compress Image afterwards, which is offered under "Keep going with this file".

If you pick a different output format, or add an AVIF, BMP or GIF, the tool decodes the picture and saves the pixels as a new file.
That also removes the metadata, but the picture is re-encoded and the size can go up or down.

### Confirm it is gone

Do not take the tool's word for it.
Open the clean copy in [View Image EXIF](/image/exif) and press the button again.
For my test file the report was one line: "No EXIF, GPS, IPTC or XMP metadata was found in this image."
A photo that was stored sideways shows one remaining line, its Orientation, which is kept so the picture stays upright.

## Which ways of sharing remove location, and which do not

There is no rule you can rely on, and services change how they work.
In general terms:

| How the photo is shared | Location data |
| --- | --- |
| Posted to a service that recompresses photos, as many social networks do | Often removed from the public copy. The service itself may still read and keep it |
| Sent in a chat as a normal, compressed photo | Often removed, but it depends on the app and its settings |
| Sent in a chat as a "file" or "document", or at original quality | Usually kept |
| Email attachment | Kept. Email sends the file as it is |
| Shared link from cloud storage | Kept. The other person downloads your original |
| Direct transfer between devices, USB, memory card | Kept |
| Uploaded to a marketplace, forum or personal website | Depends on the site. Many keep the file as it is |

Two things follow from that table.

First, "removed from the public copy" is not the same as "never shared".
A service that strips the tags has already received them.

Second, the safe habit is to clean the photo before it leaves your device, and to test anything you rely on.
Send a photo to yourself the way you normally share it, save what arrives, and open it in [View Image EXIF](/image/exif).

Many phones also let you leave the location out when you share from the gallery.
Look for an "Options" or location switch on the share screen.
That is quick for one photo, but easy to forget.

## Limits you should know

- It removes everything, not just GPS. The capture date, camera model and any copyright or caption text embedded in the file go too. The only tag that can stay is the rotation of a photo stored sideways.
- iPhone HEIC files are not accepted. Export the photo as JPG first, or change the camera format setting.
- Choosing a different output format re-encodes the picture, so the copy is no longer the same picture bit for bit. Leave "Same as input" when that matters.
- Animated GIFs are not a good fit, because the output formats are still images.
- It does nothing about what is in the picture. A house number, a street sign, a school badge or a recognisable view can locate a photo with no metadata at all.
- It cleans the file you give it. Copies already sent, posted or backed up keep their data.

## Stop saving location in new photos

If you never want location in your photos, turn it off at the source.
In your phone's privacy or location settings, find the camera app and set its location access to "Never" or "Don't allow".
New photos will then have no GPS tags, though they still carry the date and the device model.

You lose the map view in your gallery, which some people miss.
A middle path is to keep location on for your own library and clean each photo you share.

## Other files carry hidden details too

Photos are not the only files with notes inside.
PDFs store an author, a title and the software that made them, which [View PDF Metadata](/pdf/metadata) can show and remove.
Word and Excel files store names, companies and more.
The same rule applies to all of them: look at what the file says about you before you send it.
