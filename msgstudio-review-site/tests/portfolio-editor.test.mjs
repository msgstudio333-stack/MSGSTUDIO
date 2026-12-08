import test from 'node:test';
import assert from 'node:assert/strict';
import { portfolioEditor } from '../studio/admin/portfolio-editor.js';

test('portfolio metadata cannot insert markup or attributes into the editor',()=>{
  const attack='\"><img src=x onerror="alert(1)"><script>alert(2)</script>';
  const block={id:attack,type:'text',heading:attack};
  const html=portfolioEditor({doc:{id:attack,title:attack,blocks:[block]},selectedBlock:attack,device:'desktop',panel:'content',dirty:false,badge:'',canvas:'',inspector:''});
  assert.doesNotMatch(html,/<script>|<img src=x|data-document=""><img/);
  assert.match(html,/&lt;script&gt;alert\(2\)&lt;\/script&gt;/);
  assert.match(html,/data-document="&quot;&gt;&lt;img/);
});
