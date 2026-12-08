// News keeps the document draft/publication boundary and media policy intact.
const newsOrder=documents=>documents.filter(doc=>doc.kind==='news').sort((a,b)=>(b.newsDate??'').localeCompare(a.newsDate??'')||(b.publishedAt??0)-(a.publishedAt??0)||a.id.localeCompare(b.id));
const newsSummary=doc=>({id:doc.id,slug:doc.slug,title:doc.title,summary:doc.summary,cover:doc.cover,theme:doc.theme,newsCategory:doc.newsCategory,newsCoverRatio:doc.newsCoverRatio,newsDate:doc.newsDate,newsAuthor:doc.newsAuthor,newsTags:doc.newsTags??[]});
export function newsFeed(documents,params){
  const query=(params.get('q')??'').trim(),category=params.get('category')??'All',tag=params.get('tag')??'',sort=params.get('sort')??'latest',page=Number(params.get('page')??1);
  const bad=message=>{throw Object.assign(new Error(message),{status:422});};
  if(query.length>120||tag.length>30||!['All','Studio','Design','Content','Goods'].includes(category)||!['latest','oldest'].includes(sort)||!Number.isSafeInteger(page)||page<1||page>10000)bad('검색 조건을 확인해 주세요.');
  const allNews=newsOrder(documents),term=query.toLocaleLowerCase();
  const matching=allNews.filter(doc=>(!tag||(doc.newsTags??[]).some(value=>value.toLocaleLowerCase()===tag.toLocaleLowerCase()))&&(!term||`${doc.title} ${doc.summary} ${(doc.newsTags??[]).join(' ')}`.toLocaleLowerCase().includes(term)));
  const counts=Object.fromEntries(['All','Studio','Design','Content','Goods'].map(value=>[value,value==='All'?matching.length:matching.filter(doc=>doc.newsCategory===value).length]));
  const selected=matching.filter(doc=>category==='All'||doc.newsCategory===category);if(sort==='oldest')selected.reverse();
  return {items:selected.slice((page-1)*9,page*9).map(newsSummary),total:selected.length,page,pageSize:9,totalPages:Math.ceil(selected.length/9),counts,tags:[...new Set(allNews.flatMap(doc=>doc.newsTags??[]))].slice(0,12)};
}
export function newsArticle(documents,slug){
  const all=newsOrder(documents),index=all.findIndex(doc=>doc.slug===slug);if(index<0)return null;
  const article=all[index],score=doc=>(doc.newsCategory===article.newsCategory?1:0)+(doc.newsTags??[]).filter(tag=>(article.newsTags??[]).includes(tag)).length*2;
  const related=all.filter(doc=>doc.id!==article.id).sort((a,b)=>score(b)-score(a)).slice(0,3).map(newsSummary);
  return {article,previous:all[index+1]?newsSummary(all[index+1]):null,next:all[index-1]?newsSummary(all[index-1]):null,related};
}
