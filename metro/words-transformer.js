const fs = require('fs');
const crypto = require('crypto');

/**
 * English ships inside the app as one object of about 20,000 texts. A phone
 * made all of it at every start, and Home shows a small part. Here each
 * section becomes a function that runs the first time something reads it.
 *
 * Everything else goes to the transformer that was set before
 * (metro.config.js), and i18n/plural-fallback.ts knows about `__whenMade`.
 */
const WORDS = /(?:^|[\\/])i18n[\\/]locales[\\/]en\.json$/;
const PLACE = '"__WORDS__"';

/** Runs on the phone, so it may only use what is inside it. */
function makeWhenRead(parts) {
	const words = {};
	Object.defineProperty(words, '__whenMade', { value: undefined, writable: true });
	Object.keys(parts).forEach((key) => {
		const part = parts[key];
		if (typeof part !== 'function') { words[key] = part; return; }
		const keep = (value) => { Object.defineProperty(words, key, { value, writable: true, enumerable: true, configurable: true }); };
		Object.defineProperty(words, key, {
			enumerable: true,
			configurable: true,
			get() {
				const section = part();
				keep(section);
				if (words.__whenMade) words.__whenMade(section);
				return section;
			},
			set: keep,
		});
	});
	return words;
}

/** The code of the words module: an object that reads the same as the JSON. */
function wordsCode(json) {
	const parts = Object.entries(JSON.parse(json)).map(([key, value]) => {
		const text = JSON.stringify(value);
		return `${JSON.stringify(key)}:${value && typeof value === 'object' ? `function(){return ${text}}` : text}`;
	});
	return `(${makeWhenRead.toString()})({${parts.join(',')}})`;
}

async function transform(config, projectRoot, filename, data, options) {
	const inner = require(config.words_innerTransformerPath);
	if (!WORDS.test(filename)) return inner.transform(config, projectRoot, filename, data, options);
	const result = await inner.transform(config, projectRoot, filename, Buffer.from(PLACE), options);
	const [output, ...others] = result.output;
	if (!output.data.code.includes(PLACE)) throw new Error('metro/words-transformer.js: the English words did not get in');
	const code = output.data.code.replace(PLACE, () => wordsCode(data.toString('utf8')).replace(/\s*\n\s*/g, ' '));
	return { ...result, output: [{ ...output, data: { ...output.data, code } }, ...others] };
}

function getCacheKey(config, ...rest) {
	const path = config.words_innerTransformerPath;
	const own = require(path).getCacheKey?.(config, ...rest) ?? '';
	return crypto.createHash('sha1').update(own).update(fs.readFileSync(path)).digest('hex');
}

module.exports = { transform, getCacheKey, wordsCode };
