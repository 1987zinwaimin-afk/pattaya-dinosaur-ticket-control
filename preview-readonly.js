/* PDK Preview Safety Guard — free, non-production read-only mode.
   Installed before Owner/Staff Supabase clients are created. */
(function () {
  'use strict';
  var host = String(location.hostname || '').toLowerCase();
  var productionHosts = ['pattaya-dinosaur-ticket-control.vercel.app'];
  // Allow full feature testing only on this project's own Vercel Preview deployments.
  // Other non-production hosts remain protected by the read-only guard below.
  var projectPreviewHost = /^pattaya-dinosaur-ticket-control(?:-[a-z0-9-]+)?\\.vercel\\.app$/.test(host);
  if (productionHosts.indexOf(host) !== -1 || projectPreviewHost) {
    window.__PDK_PREVIEW_READ_ONLY__ = false;
    return;
  }
  // Mark unrelated non-production deployments as Preview before checking external libraries.
  // Staff's isolated Demo Login must never wait on the live Staff access gate.
  window.__PDK_PREVIEW_READ_ONLY__ = true;
  if (!window.supabase || typeof window.supabase.createClient !== 'function') return;

  var originalCreateClient = window.supabase.createClient;
  var blockedMessage = 'Preview is in read-only mode. Changes, uploads and deletions are disabled to protect Production data.';
  var blockedError = function () {
    return { message: blockedMessage, code: 'PDK_PREVIEW_READ_ONLY', details: null, hint: null };
  };
  var blockedResult = function (data) { return Promise.resolve({ data: data == null ? null : data, error: blockedError() }); };
  var queryMutations = new Set(['insert', 'update', 'upsert', 'delete']);
  // Allow the new tips feature to be tested safely in Owner Preview. All other tables remain read-only.
  var previewWritableTables = new Set(['dino_meet_greet_tips']);
  var storageMutations = new Set(['upload', 'uploadToSignedUrl', 'createSignedUploadUrl', 'remove', 'update', 'move', 'copy']);
  var blockedAuthMethods = new Set(['signUp', 'updateUser', 'resetPasswordForEmail', 'resend', 'verifyOtp', 'signInWithOtp', 'signInWithOAuth']);
  var readOnlyRpc = new Set(['get_my_staff_birthday', 'lookup_staff_account_by_id']);

  function protectQuery(builder, tableName) {
    var state = { blocked: false, table: String(tableName || '') };
    var proxy;
    proxy = new Proxy(builder, {
      get: function (target, prop) {
        if (prop === 'then' || prop === 'catch' || prop === 'finally') {
          if (state.blocked) {
            var failed = Promise.resolve({ data: null, error: blockedError() });
            return prop === 'then' ? failed.then.bind(failed) : failed[prop].bind(failed);
          }
          var promiseMethod = Reflect.get(target, prop, target);
          return typeof promiseMethod === 'function' ? promiseMethod.bind(target) : promiseMethod;
        }
        // A blocked write keeps any chain (.select().single()) alive so the read-only message is shown.
        if (state.blocked) return function () { return proxy; };
        var value = Reflect.get(target, prop, target);
        if (typeof value !== 'function') return value;
        if (queryMutations.has(String(prop)) && !previewWritableTables.has(state.table)) {
          return function () { state.blocked = true; return proxy; };
        }
        return function () {
          if (state.blocked) return proxy;
          var result = value.apply(target, arguments);
          if (result && typeof result === 'object' && typeof result.then === 'function') return result;
          return result && typeof result === 'object' ? protectQuery(result, state.table) : result;
        };
      }
    });
    return proxy;
  }

  function protectStorageBucket(bucket) {
    return new Proxy(bucket, {
      get: function (target, prop) {
        var value = Reflect.get(target, prop, target);
        if (storageMutations.has(String(prop))) return function () { return blockedResult(); };
        return typeof value === 'function' ? value.bind(target) : value;
      }
    });
  }

  function protectSchemaClient(schemaClient) {
    return new Proxy(schemaClient, {
      get: function (target, prop) {
        if (prop === 'from') return function () { return protectQuery(target.from.apply(target, arguments), arguments[0]); };
        if (prop === 'rpc') return function (name) {
          if (!readOnlyRpc.has(String(name))) return blockedResult();
          return target.rpc.apply(target, arguments);
        };
        var value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      }
    });
  }

  function protectClient(client) {
    return new Proxy(client, {
      get: function (target, prop) {
        if (prop === 'from') return function () { return protectQuery(target.from.apply(target, arguments), arguments[0]); };
        if (prop === 'schema') return function () { return protectSchemaClient(target.schema.apply(target, arguments)); };
        if (prop === 'rpc') return function (name) {
          if (!readOnlyRpc.has(String(name))) return blockedResult();
          return target.rpc.apply(target, arguments);
        };
        if (prop === 'functions') {
          var functions = target.functions;
          return new Proxy(functions, { get: function (fnTarget, fnProp) {
            if (fnProp === 'invoke') return function () { return blockedResult(); };
            var fnValue = Reflect.get(fnTarget, fnProp, fnTarget);
            return typeof fnValue === 'function' ? fnValue.bind(fnTarget) : fnValue;
          }});
        }
        if (prop === 'storage') {
          var storage = target.storage;
          return new Proxy(storage, { get: function (storageTarget, storageProp) {
            var storageValue = Reflect.get(storageTarget, storageProp, storageTarget);
            if (storageProp === 'from') return function () { return protectStorageBucket(storageTarget.from.apply(storageTarget, arguments)); };
            return typeof storageValue === 'function' ? storageValue.bind(storageTarget) : storageValue;
          }});
        }
        if (prop === 'auth') {
          var auth = target.auth;
          return new Proxy(auth, { get: function (authTarget, authProp) {
            if (blockedAuthMethods.has(String(authProp))) return function () { return blockedResult(authProp === 'signUp' ? { user: null, session: null } : null); };
            if (authProp === 'admin') {
              var admin = authTarget.admin;
              return new Proxy(admin, { get: function (adminTarget, adminProp) {
                var adminValue = Reflect.get(adminTarget, adminProp, adminTarget);
                return typeof adminValue === 'function' ? function () { return blockedResult(); } : adminValue;
              }});
            }
            var authValue = Reflect.get(authTarget, authProp, authTarget);
            return typeof authValue === 'function' ? authValue.bind(authTarget) : authValue;
          }});
        }
        var value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      }
    });
  }

  window.supabase.createClient = function () {
    return protectClient(originalCreateClient.apply(this, arguments));
  };

  // The read-only protections above remain active. Hide only the fixed banner so
  // application error messages underneath remain visible in Preview.
})();