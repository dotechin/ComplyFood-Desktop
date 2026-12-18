'use strict';
// Small bridge: the loading page can show the start-up messages from the main process.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('complyfood', {
  onStatus: (callback) => {
    ipcRenderer.on('complyfood:status', (_event, payload) => callback(payload));
  },
});
