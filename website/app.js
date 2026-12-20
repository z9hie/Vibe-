const repository = 'z9hie/Vibe-';
const releasesUrl = `https://github.com/${repository}/releases`;
const state = document.querySelector('[data-release-state]');
const note = document.querySelector('[data-release-note]');
const dot = document.querySelector('[data-release-dot]');
const installerLink = document.querySelector('[data-installer]');
const portableLink = document.querySelector('[data-portable]');
const installerDetail = document.querySelector('[data-installer-detail]');
const portableDetail = document.querySelector('[data-portable-detail]');
const versionLabel = document.querySelector('[data-version]');

function setDownload(link, detail, asset, description) {
  if (!asset?.browser_download_url) {
    link.href = releasesUrl;
    link.setAttribute('aria-disabled', 'true');
    detail.textContent = description;
    return false;
  }
  link.href = asset.browser_download_url;
  link.removeAttribute('aria-disabled');
  detail.textContent = `${(asset.size / 1024 / 1024).toFixed(0)} МБ · Windows x64`;
  return true;
}

function findInstaller(assets) {
  return assets.find(({ name }) => /setup.*\.exe$/i.test(name) || /installer.*\.exe$/i.test(name));
}

function findPortable(assets) {
  return assets.find(({ name }) => /portable.*\.exe$/i.test(name)) ||
    assets.find(({ name }) => /^VibePlayer[\s._-]+\d[^/]*\.exe$/i.test(name));
}

async function loadRelease() {
  try {
    const response = await fetch(`https://api.github.com/repos/${repository}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!response.ok) throw new Error('Release unavailable');
    const release = await response.json();
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const installer = findInstaller(assets);
    const portable = findPortable(assets);
    const version = release.tag_name || release.name || 'Последняя версия';
    versionLabel.textContent = `VibePlayer ${version}`;

    const hasInstaller = setDownload(installerLink, installerDetail, installer, 'Ожидает публикации');
    const hasPortable = setDownload(portableLink, portableDetail, portable, 'Запуск без установки');
    if (hasInstaller || hasPortable) {
      dot.classList.add('ready');
      state.textContent = `Доступна версия ${version}`;
      note.textContent = hasInstaller && hasPortable
        ? 'Выбери обычную установку или запуск без установки.'
        : 'В релизе опубликован один вариант загрузки.';
    } else {
      state.textContent = `Релиз ${version}`;
      note.textContent = 'Файлы этой версии ещё не опубликованы. Открой страницу релизов, чтобы проверить обновления.';
    }
  } catch {
    state.textContent = 'Загрузки пока не опубликованы';
    note.textContent = 'Список релизов временно недоступен. Проверь страницу проекта на GitHub.';
    versionLabel.textContent = 'VibePlayer';
    for (const link of [installerLink, portableLink]) {
      link.href = releasesUrl;
      link.setAttribute('aria-disabled', 'true');
    }
    installerDetail.textContent = 'Страница релизов';
    portableDetail.textContent = 'Страница релизов';
  }
}

for (const link of [installerLink, portableLink]) {
  link.addEventListener('click', (event) => {
    if (link.getAttribute('aria-disabled') === 'true') {
      event.preventDefault();
      window.open(releasesUrl, '_blank', 'noopener,noreferrer');
    }
  });
}

void loadRelease();
