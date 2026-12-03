import english from './en.json';
import { installEnglish } from './translateRuntime.js';
installEnglish(english);
export { translate } from './translateRuntime.js';
