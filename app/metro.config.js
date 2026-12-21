// Metro : l'appli lit aussi le catalogue des plateformes partagé avec la PWA (../pwa/services.json).
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, '../pwa')];

module.exports = config;
