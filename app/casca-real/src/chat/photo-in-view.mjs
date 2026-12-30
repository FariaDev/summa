// @ts-check
/* A foto do celular aparece na bandeja com o fade que todo anexo já tem. Aqui só
   se diz se ela está à vista; quando não está, um aviso por escrito a anuncia. */

/**
 * @param {{tray: string, src?: string, doc?: Document}} options
 * @returns {boolean}
 * @example if(!photoInView({tray:'#attachments',src:S.attachments.at(-1)?.dataUrl}))toast(t('phone.attached'));
 */
export function photoInView({tray, src, doc = document}) {
  const images = /** @type {HTMLImageElement[]} */ ([...(doc.querySelector(tray)?.querySelectorAll('img') || [])]);
  const image = images.findLast((one) => one.src === src);
  const box = (image?.closest('.attachment') || image)?.getBoundingClientRect();
  const view = doc.defaultView;
  return !!box?.width && !!view && box.bottom > 0 && box.top < view.innerHeight && box.right > 0 && box.left < view.innerWidth;
}
