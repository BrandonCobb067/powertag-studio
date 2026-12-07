import {defineConfig} from 'vite';
import {nodePolyfills} from 'vite-plugin-node-polyfills';
export default defineConfig({plugins:[nodePolyfills({include:['crypto','buffer','stream','events','util','process','string_decoder','vm']})],build:{target:'es2022'}});
