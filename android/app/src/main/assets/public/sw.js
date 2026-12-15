/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-43e44e5a'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "syt-logo.svg",
    "revision": "0e067b4942b0718d8168aa0afcddd44d"
  }, {
    "url": "registerSW.js",
    "revision": "1872c500de691dce40960bb85481de07"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "63b8d315db61292a1a78f486a6ab6be5"
  }, {
    "url": "pwa-512x512.png",
    "revision": "9fdc2fd93d6254d9718d237d3c82a02f"
  }, {
    "url": "pwa-192x192.png",
    "revision": "77f4d3649da64d62eb244b45401367be"
  }, {
    "url": "offline.html",
    "revision": "1a7324c9205a32e99016e82b191d7259"
  }, {
    "url": "index.html",
    "revision": "7d367d149c1f6e3371f5bad6f0900f2a"
  }, {
    "url": "favicon.ico",
    "revision": "38f9b64238b17722f34349bfc22d47f5"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "4781239a0884622c888c515813caeaf2"
  }, {
    "url": "assets/index-CpTHtAme.js",
    "revision": null
  }, {
    "url": "assets/index-B33m2vvo.css",
    "revision": null
  }, {
    "url": "assets/aistudio/image_25f0d01c.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "4781239a0884622c888c515813caeaf2"
  }, {
    "url": "favicon.ico",
    "revision": "38f9b64238b17722f34349bfc22d47f5"
  }, {
    "url": "offline.html",
    "revision": "1a7324c9205a32e99016e82b191d7259"
  }, {
    "url": "pwa-192x192.png",
    "revision": "77f4d3649da64d62eb244b45401367be"
  }, {
    "url": "pwa-512x512.png",
    "revision": "9fdc2fd93d6254d9718d237d3c82a02f"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "63b8d315db61292a1a78f486a6ab6be5"
  }, {
    "url": "assets/aistudio/image_25f0d01c.png",
    "revision": "d995be97e8780959a9e5fe9db49fc5ca"
  }, {
    "url": "manifest.webmanifest",
    "revision": "3a898cf4eee9e166a1ceea49d7b7d0b0"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("/index.html"), {
    denylist: [/^\/api\//]
  }));
  workbox.registerRoute(/\/api\/.*/i, new workbox.NetworkOnly(), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
