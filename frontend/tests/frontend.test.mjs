import assert from 'assert';
import { TRANSLATIONS, t } from '../src/i18n/translations.js';

console.log('================================================================');
console.log('  RUNNING RESQFLOW AI FRONTEND UNIT TESTS                       ');
console.log('================================================================\n');

let passed = 0;
const check = (name, cond, detail = '') => {
  if (!cond) {
    console.error(`  [FAIL] ${name} ${detail}`);
    throw new Error(`Test failed: ${name} ${detail}`);
  }
  passed++;
  console.log(`  [PASS] ${name}`);
};

// 1. All English translation keys exist in Hindi and Bengali
const enKeys = Object.keys(TRANSLATIONS.en);
check('Test 1: Hindi and Bengali have 100% key parity with English',
  enKeys.every(k => typeof TRANSLATIONS.hi[k] === 'string' && TRANSLATIONS.hi[k].length > 0) &&
  enKeys.every(k => typeof TRANSLATIONS.bn[k] === 'string' && TRANSLATIONS.bn[k].length > 0)
);

// 2. Hindi uses Devanagari & Bengali uses Bangla script
check('Test 2: Hindi and Bengali translations use proper Unicode scripts',
  /[\u0900-\u097F]/.test(t('hi', 'appTitle')) &&
  /[\u0980-\u09FF]/.test(t('bn', 'appTitle'))
);

// 3. Fallback to English for unknown language code
check('Test 3: Unknown language code safely falls back to English',
  t('fr', 'confirmBtn') === 'Confirm'
);

console.log(`\n================================================================`);
console.log(`  FRONTEND UNIT TESTS PASSED: ${passed} / ${passed} (100%)`);
console.log(`================================================================\n`);
