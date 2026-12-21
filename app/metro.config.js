// Metro : l'appli lit aussi le catalogue des plateformes et les logos partagés avec la PWA (../pwa).
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, '../pwa')];
// Les fichiers de ../pwa (logos SVG) trouvent leurs dépendances dans les node_modules de l'appli
config.resolver.nodeModulesPaths = [...(config.resolver.nodeModulesPaths ?? []), path.resolve(__dirname, 'node_modules')];

module.exports = config;
