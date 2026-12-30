function validatePicture(pic: Backdrop) {
  if (
    !pic ||
    typeof pic.src !== 'string' ||
    pic.src.length > 2800000 ||
    !imagePattern.test(pic.src) ||
    !imageFits.includes(pic.fit) ||
    !imageAnchors.includes(pic.anchor) ||
    typeof pic.fixed !== 'boolean' ||
    !Number.isInteger(pic.opacity) ||
    pic.opacity < 0 ||
    pic.opacity > 100
  )
    throw Error('Invalid background picture or placement.');
}
function imageChooser(label: string, key: string) {
  return `<div class="logo-row"><label class="outline">${icon('image')} Choose image<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-label="${label}" data-upload="${key}"></label>${btn('clear' + key, 'Remove')}</div>`;
}
function wireImage(
  form: HTMLFormElement,
  key: string,
  initial: string | undefined,
  change: (v?: string) => void,
) {
  const file = $<HTMLInputElement>('[data-upload="' + key + '"]', form);
  const save = $<HTMLButtonElement>('footer .primary', form);
  const remove = $<HTMLButtonElement>('[data-act=clear' + key + ']', form);
  remove.disabled = !initial;
  remove.onclick = () => {
    file.value = '';
    initial = undefined;
    remove.disabled = true;
    change();
    $('.error', form).textContent = '';
  };
  file.onchange = async () => {
    const f = file.files?.[0];
    if (!f) return;
    save.disabled = file.disabled = remove.disabled = true;
    try {
      if (f.size > 2097152 || !/^image\/(png|jpeg|webp|gif)$/.test(f.type))
        throw Error('Choose a PNG, JPEG, WebP or GIF under 2 MiB.');
      const src = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(Error('Could not read image.'));
        reader.readAsDataURL(f);
      });
      const img = new Image();
      img.src = src;
      await img.decode();
      if (!form.isConnected) return;
      initial = src;
      change(src);
      $('.error', form).textContent = '';
    } catch (e: any) {
      $('.error', form).textContent = e.message;
      file.value = '';
    } finally {
      file.disabled = false;
      remove.disabled = !initial;
      save.disabled = !!form.querySelector('[data-upload]:disabled');
    }
  };
}
function pictureControls(pic?: Backdrop | null, perPage = false) {
  return `<section class="picture-controls">
 <header><b>Background picture</b></header>
 ${perPage ? `<select name="pictureMode" aria-label="Background picture">${choice(['Use app setting', 'No picture', 'Custom picture'], pic === null ? 'No picture' : pic ? 'Custom picture' : 'Use app setting')}</select>` : ''}
 <div id="pictureUpload">${imageChooser('Upload background', 'Picture')}
 <p class="hint">PNG, JPEG, WebP or GIF up to 2 MiB</p>
 <div id="pictureOptions">
 <div class="picture-grid">${box('Image fit', `<select name="fit">${choice([...imageFits], pic?.fit)}</select>`)}
 ${box(
   'Position',
   `<select name="anchor">${options(
     imageAnchors.map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) })),
     pic?.anchor,
   )}</select>`,
 )}</div>
 <label class="opacity">Opacity<input type="range" name="opacity" min="0" max="100" value="${pic?.opacity ?? 100}"><output></output></label>
 <label><input type="checkbox" name="fixed" ${pic?.fixed ? 'checked' : ''}> Keep image fixed while scrolling</label>
 </div></div></section>`;
}
function wirePicture(form: HTMLFormElement, initial: Backdrop | null | undefined, preview: () => void) {
  let src = initial?.src;
  wireImage(form, 'Picture', src, (v) => {
    src = v;
    preview();
  });
  return (f: FormData): Backdrop | null | undefined => {
    const mode = f.get('pictureMode');
    $('#pictureUpload', form).hidden = !!mode && mode !== 'Custom picture';
    $('#pictureOptions', form).hidden = !src;
    $('output', form).textContent = f.get('opacity') + '%';
    if (mode === 'Use app setting') return undefined;
    if (mode === 'No picture') return null;
    return src
      ? {
          src,
          fit: f.get('fit') as Backdrop['fit'],
          anchor: f.get('anchor') as Backdrop['anchor'],
          fixed: f.has('fixed'),
          opacity: Number(f.get('opacity')),
        }
      : undefined;
  };
}

function checkBranding(p: Project) {
  const b = p.branding;
  if (b?.picture !== undefined) validatePicture(b.picture);
  for (const page of p.pages) if (page.picture != null) validatePicture(page.picture);
  if (b?.logo && (!imagePattern.test(b.logo) || b.logo.length > 2800000))
    throw Error('Expected a PNG, JPEG, GIF or WebP logo under 2 MiB');
  const fields = [
    b?.publisher,
    b?.license,
    ...p.pages.flatMap((page) => page.slots.map((s) => s.addLabel)),
  ];
  if (fields.some((v) => v !== undefined && typeof v !== 'string')) throw Error('Invalid branding text');
  const hues = [
    ...Object.values(b?.theme || {}),
    ...p.pages.flatMap((page) => [page.background, ...page.slots.map((s) => s.addColor)]),
  ];
  if (hues.some((v) => v !== undefined && (typeof v !== 'string' || !color(v))))
    throw Error('Invalid theme color');
}
function colorField(key: string, label: string, v: string) {
  return `<div class="tone"><label for="tone-${key}">${label}</label><div><input aria-label="${label} picker" type="color" value="${v}"><input id="tone-${key}" name="${key}" value="${v}" maxlength="7" required pattern="#[0-9A-Fa-f]{6}"></div></div>`;
}
function wireColors(container: HTMLElement) {
  for (const row of $$('.tone', container)) {
    const [picker, hex] = $$<HTMLInputElement>('input', row);
    picker.oninput = () => (hex.value = picker.value);
    hex.oninput = () => {
      if (color(hex.value)) picker.value = hex.value;
    };
  }
}
function brandingForm() {
  const b = p.branding || {};
  let logo = b.logo;
  const labels: Record<keyof Theme, string> = {
    background: 'Page background',
    header: 'Header',
    nav: 'Navigation bar',
    accent: 'Active tab',
    button: 'Buttons',
  };
  const keys = Object.keys(defaults) as (keyof Theme)[];
  function values(f: FormData): Branding {
    return {
      logo,
      picture: picture(f) ?? undefined,
      publisher: String(f.get('publisher')).trim(),
      license: String(f.get('license')).trim(),
      theme: Object.fromEntries(keys.map((k) => [k, color(String(f.get(k)), defaults[k])])),
    };
  }
  dialog(
    'Branding & license',
    `<div class="branding">
 <div><div class="eyebrow">App identity</div>
 ${box('Application name', input('appName', p.name, 'maxlength="80" required'))}
 ${box('Publisher', input('publisher', b.publisher, 'maxlength="80" placeholder="Company or author"'))}
 <div class="field"><span>Logo</span>${imageChooser('Upload logo', 'Logo')}</div>
 <p class="hint">PNG, JPEG, WebP or GIF up to 2 MiB</p>
 ${pictureControls(b.picture)}
 ${box('About & contact', `<textarea name="about" rows="3">${esc(p.about)}</textarea>`)}
 ${box('Application license', `<textarea name="license" rows="4" placeholder="Enter terms for your application">${esc(b.license)}</textarea>`)}
 <p class="hint">Shown in About alongside the runtime’s open-source notices.</p></div>
 <div><div class="eyebrow">Live preview</div><div id="swatchPreview"></div>
 <header><b>Theme colors</b>${btn('resetTheme', 'Reset')}</header>
 ${keys.map((k) => colorField(k, labels[k], b.theme?.[k] || defaults[k])).join('')}
 <p class="hint">Customize individual page backgrounds and collection buttons in Pages.</p></div></div>`,
    'Save branding',
    (f) => {
      const name = String(f.get('appName')).trim();
      if (!name) throw Error('Enter an application name.');
      mutate(() => {
        p.name = name;
        p.about = String(f.get('about')).trim();
        p.branding = values(f);
      });
    },
  );
  const form = $<HTMLFormElement>('#dialog form');
  const picture = wirePicture(form, b.picture, preview);
  wireImage(form, 'Logo', logo, (v) => {
    logo = v;
    preview();
  });
  wireColors(form);
  function preview() {
    const f = new FormData(form),
      draft = values(f);
    $('#swatchPreview').innerHTML =
      `<div class="mock" style="${themeStyle(draft.theme)}"><div>${brandName(String(f.get('appName')), draft)}</div><nav><b>${esc(p.pages[0]?.name || 'Home')}</b><span>${esc(p.pages[1]?.name || 'Details')}</span></nav><footer><strong>${esc(p.pages[0]?.name || 'Home')}</strong><span>+ Add item</span></footer></div>`;
    paintPicture($('.mock footer'), draft.picture, true);
  }
  form.oninput = preview;
  $('[data-act=resetTheme]', form).onclick = () => {
    keys.forEach((k) => {
      const hex = $<HTMLInputElement>('#tone-' + k);
      hex.value = defaults[k];
      hex.dispatchEvent(new Event('input'));
    });
    preview();
  };
  preview();
}
function overrideColor(key: string, label: string, value: string | undefined, base: string) {
  return `<div class="override"><label><input type="checkbox" name="${key}Custom" ${value ? 'checked' : ''}> Custom ${label.toLowerCase()}</label>${colorField(key, label, value || base)}</div>`;
}
function wireOverride() {
  const div = $('.override');
  wireColors(div);
  const tick = $<HTMLInputElement>('[type=checkbox]', div);
  const colors = $$<HTMLInputElement>('.tone input', div);
  function toggle() {
    colors.forEach((c) => (c.disabled = !tick.checked));
  }
  tick.onchange = toggle;
  toggle();
}
function backgroundForm(id: string) {
  const page = byId(p.pages, id)!;
  dialog(
    page.name + ' · Appearance',
    overrideColor(
      'background',
      'Page background',
      page.background,
      p.branding?.theme?.background || defaults.background,
    ) +
      '<div class="picture-sample"></div>' +
      pictureControls(page.picture, true),
    'Save',
    (f) =>
      mutate(() => {
        const pic = picture(f);
        if (f.get('pictureMode') === 'Custom picture' && !pic)
          throw Error('Choose a background picture first.');
        byId(p.pages, id)!.picture = pic;
        byId(p.pages, id)!.background = f.has('backgroundCustom')
          ? String(f.get('background'))
          : undefined;
      }),
  );
  wireOverride();
  const form = $<HTMLFormElement>('#dialog form');
  const picture = wirePicture(form, page.picture, preview);
  function preview() {
    const data = new FormData(form),
      pic = picture(data),
      sample = $('.picture-sample');
    sample.style.backgroundColor = color(
      String(data.get('background')),
      p.branding?.theme?.background || defaults.background,
    );
    sample.replaceChildren();
    paintPicture(sample, pic === undefined ? p.branding?.picture : pic, true);
  }
  form.oninput = form.onchange = preview;
  preview();
}
