const APP_ID = 'app.vibe.player';

function configureYouTubePlayer(webContents) {
  webContents.session.webRequest.onBeforeSendHeaders(
    { urls: ['https://www.youtube.com/embed/*'] },
    (details, callback) => {
      if (details.webContentsId !== webContents.id || details.resourceType !== 'subFrame') {
        callback({ requestHeaders: details.requestHeaders });
        return;
      }

      const requestHeaders = Object.fromEntries(
        Object.entries(details.requestHeaders).filter(([name]) => name.toLowerCase() !== 'referer'),
      );
      requestHeaders.Referer = `https://${APP_ID}/`;
      callback({ requestHeaders });
    },
  );
}

module.exports = { APP_ID, configureYouTubePlayer };
