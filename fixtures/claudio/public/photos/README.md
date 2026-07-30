# Photos folder

Drop image files (`.jpg`, `.png`, `.webp`) directly into this folder. They will be served at `/photos/<filename>`.

## To add a photo to the gallery

1. Save the image here, e.g. `site/public/photos/milan-2024.jpg`
2. Open `site/src/content/pages/photos.yaml`
3. Add an entry under `items:` for the `photo_gallery` slot:

   ```yaml
   - src: /photos/milan-2024.jpg
     alt: "View of the Duomo at sunset"   # describe what's in the image (for screen readers)
     caption: "Milan, Erasmus 2024"        # optional, shown under the thumbnail
   ```

4. Run `npm run build` (or `npm run dev`) — the photo appears in the grid.

## Tips

- Reasonable dimensions: long edge between **1200–2000 px**, file size under ~500 KB. The grid thumbnails are cropped to a 4:3 aspect ratio (`object-fit: cover`); clicking a photo opens the original at full size in a new tab.
- `alt` text is required and is what a screen reader announces. `caption` is optional.
- File names: stick to lowercase, hyphens, no spaces (e.g. `tum-graduation-2025.jpg`).
