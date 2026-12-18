/* PDK Preview Safety Guard — free, non-production read-only mode.
   Production canonical hostname remains unchanged. This guard is installed
   before the Owner/Staff Supabase clients are created. */
(function () {
  'use strict';
  var host = String(location.hostname || '').toLowerCase();
  var productionHosts = ['pattaya-dinosaur-ticket-control.vercel.app'];
  if (productionHosts.indexOf(host) !== -1) return;
  if (!window.supabase || typeof window.supabase.createClient !== 'function') return;
  if (window.__PDK_PREVIEW_READ_ONLY__) return;
  window.__PDK_PREVIEW_READ_ONLY__ = true;

  var originalCreateClient = window.supabase.createClient;
  var blockedMessage = 'Preview is in read-only mode. Changes, uploads and deletions are disabled to protect Production data.';
  var blockedError = function () {
    return { message: blockedMessage, code: 'PDK_PREVIEW_READ_ONLY', details: null, hint: null };
  };
  var queryMutations = new Set(['insert', 'update', 'upsert', 'delete']);
  var storageMutations = new Set([
    'upload', 'uploadToSignedUrl', 'createSignedUploadUrl',
    'remove', 'update', 'move', 'copy'
  ]);
  var readOnlyRpc = new Set(['get_my_staff_birthday', 'lookup_staff_account_by_id']);

  function protectQuery(builder) {
    var state = { blocked: false };
    var proxy;
    proxy = new Proxy(builder, {
      get: function (target, prop) {
        if (prop === 'then' && state.blocked) {
          return function (resolve, reject) {
            return Promise.resolve({ data: null, error: blockedError() }).then(resolve, reject);
          };
        }
        if ((prop === 'catch' || prop === 'finally') && state.blocked) {
          return function (callback) {
            var promise = Promise.resolve({ data: null, error: blockedError() });
            return prop === 'catch' ? promise.catch(callback) : promise.finally(callback);
          };
        }
        var value = Reflect.get(target, prop, target);
        if (typeof value !== 'function') return value;
        if (queryMutations.has(String(prop))) {
          return function () {
            state.blocked = true;
            return proxy;
          };
        }
        return function () {
          if (state.blocked) return proxy;
          var result = value.apply(target, arguments);
          return result && typeof result === 'object' ? protectQuery(result) : result;
        };
      }
    });
    return proxy;
  }

  function protectStorageBucket(bucket) {
    return new Proxy(bucket, {
      get: function (target, prop) {
        var value = Reflect.get(target, prop, target);
        if (storageMutations.has(String(prop))) {
          return function () { return Promise.resolve({ data: null, error: blockedError() }); };
        }
        return typeof value === 'function' ? value.bind(target) : value;
      }
    });
  }

  function protectClient(client) {
    return new Proxy(client, {
      get: function (target, prop) {
        if (prop === 'from') {
          return function () { return protectQuery(target.from.apply(target, arguments)); };
        }
        if (prop === 'rpc') {
          return function (name) {
            if (!readOnlyRpc.has(String(name))) {
              return Promise.resolve({ data: null, error: blockedError() });
            }
            return target.rpc.apply(target, arguments);
          };
        }
        if (prop === 'storage') {
          var storage = target.storage;
          return new Proxy(storage, {
            get: function (storageTarget, storageProp) {
              var storageValue = Reflect.get(storageTarget, storageProp, storageTarget);
              if (storageProp === 'from') {
                return function () {
                  return protectStorageBucket(storageTarget.from.apply(storageTarget, arguments));
                };
              }
              return typeof storageValue === 'function' ? storageValue.bind(storageTarget) : storageValue;
            }
          });
        }
        if (prop === 'auth') {
          var auth = target.auth;
          return new Proxy(auth, {
            get: function (authTarget, authProp) {
              if (authProp === 'signUp') {
                return function () { return Promise.resolve({ data: { user: null, session: null }, error: blockedError() }); };
              }
              var authValue = Reflect.get(authTarget, authProp, authTarget);
              return typeof authValue === 'function' ? authValue.bind(authTarget) : authValue;
            }
          });
        }
        var value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      }
    });
  }

  window.supabase.createClient = function () {
    return protectClient(originalCreateClient.apply(this, arguments));
  };

  function showPreviewNotice() {
    if (!document.body || document.getElementById('pdk-preview-readonly-notice')) return;
    var notice = document.createElement('div');
    notice.id = 'pdk-preview-readonly-notice';
    notice.textContent = 'PREVIEW SAFE MODE · READ ONLY — uploads, edits and deletions are disabled';
    notice.setAttribute('role', 'status');
    notice.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483000;padding:7px 12px;text-align:center;background:#8a5b12;color:#fff;font:700 11px/1.35 system-ui,sans-serif;letter-spacing:.035em;box-shadow:0 2px 8px #0005;pointer-events:none';
    document.body.appendChild(notice);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', showPreviewNotice, { once: true });
  } else {
    showPreviewNotice();
  }
})();
