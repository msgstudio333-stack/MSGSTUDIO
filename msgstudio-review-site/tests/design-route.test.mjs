import test from 'node:test';
import assert from 'node:assert/strict';
import { designCategories, designCategoryHash, readDesignRoute } from '../site/design-route.js';

test('all Design submenu links round-trip to the correct filter and retain project routes',()=>{
  for(const category of designCategories){const hash=designCategoryHash(category);assert.deepEqual(readDesignRoute(hash),{type:'grid',category});}
  assert.deepEqual(readDesignRoute('#design/sweat-box'),{type:'project',slug:'sweat-box'});
  assert.equal(readDesignRoute('#content'),null);
  assert.deepEqual(readDesignRoute('#design?category=unknown'),{type:'grid',category:'All'});
  assert.equal(designCategoryHash('unknown'),'#design');
});
