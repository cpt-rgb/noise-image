import sharp from 'sharp';
const f = process.argv[2];
const m = await sharp(f).metadata();
console.log('metadata:', {
  format: m.format, space: m.space, channels: m.channels,
  bitsPerSample: m.bitsPerSample, depth: m.depth,
  width: m.width, height: m.height,
  orientation: m.orientation, hasAlpha: m.hasAlpha, pages: m.pages,
});
const { info, data } = await sharp(f).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const expected = info.width * info.height * info.channels;
console.log('raw info:', info);
console.log('bytes:', data.length, '| expected for 8-bit:', expected,
            '| bytes/sample:', data.length / expected);
console.log('metadata vs raw dims match:', m.width === info.width && m.height === info.height);